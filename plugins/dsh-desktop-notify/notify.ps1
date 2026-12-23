# Toast helper for @local/dsh-desktop-notify.
#
# The Host passes every value through the environment, never the command line,
# so titles and bodies with quotes, newlines, or non-Latin text arrive intact.
# Inputs:  DSH_NOTIFY_TITLE / BODY / DETAIL   toast text lines, first one bold
#          DSH_NOTIFY_AUMID                    AppUserModelId to attribute it to
#          DSH_NOTIFY_FALLBACK_AUMID           second attempt if the first fails
#          DSH_NOTIFY_SILENT                   1 = no sound
#          DSH_NOTIFY_SCENARIO                 reminder | alarm | urgent | incoming-call
#          DSH_NOTIFY_LAUNCH                   protocol URI opened on click
#          DSH_NOTIFY_SKIP_FOCUSED             1 = keep quiet while DSH is foreground
#          DSH_NOTIFY_FOCUS_TARGETS            comma-separated process names
#          DSH_NOTIFY_LOG                      optional file for one line per attempt
# Exit codes: 0 shown, 2 skipped because the app owns the foreground, 1 failed.
$ErrorActionPreference = 'Stop'

$title = [string]$env:DSH_NOTIFY_TITLE
$body = [string]$env:DSH_NOTIFY_BODY
$detail = [string]$env:DSH_NOTIFY_DETAIL
$aumid = [string]$env:DSH_NOTIFY_AUMID
$fallbackAumid = [string]$env:DSH_NOTIFY_FALLBACK_AUMID
$silent = ([string]$env:DSH_NOTIFY_SILENT) -eq '1'
$scenario = [string]$env:DSH_NOTIFY_SCENARIO
$launch = [string]$env:DSH_NOTIFY_LAUNCH
$skipFocused = ([string]$env:DSH_NOTIFY_SKIP_FOCUSED) -eq '1'
$focusTargets = [string]$env:DSH_NOTIFY_FOCUS_TARGETS
$logPath = [string]$env:DSH_NOTIFY_LOG

if ([string]::IsNullOrWhiteSpace($aumid)) { $aumid = 'com.deepseek.dsh' }

function Write-HelperLog([string]$message) {
    if ([string]::IsNullOrWhiteSpace($logPath)) { return }
    try {
        Add-Content -LiteralPath $logPath -Value ((Get-Date).ToString('s') + ' ' + $message) -Encoding UTF8
    } catch {
        # A log that cannot be written is never worth failing the toast.
    }
}

function ConvertTo-XmlText([string]$value) {
    if ([string]::IsNullOrEmpty($value)) { return '' }
    $escaped = $value.Replace('&', '&amp;').Replace('<', '&lt;').Replace('>', '&gt;')
    $escaped = $escaped.Replace('"', '&quot;').Replace("'", '&apos;')
    return $escaped
}

# Skip the toast while the user is already looking at the app that owns it.
if ($skipFocused -and -not [string]::IsNullOrWhiteSpace($focusTargets)) {
    try {
        Add-Type -Namespace DshNotify -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll", SetLastError = true)] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
'@
        $window = [DshNotify.Native]::GetForegroundWindow()
        $processId = [uint32]0
        [void][DshNotify.Native]::GetWindowThreadProcessId($window, [ref]$processId)
        if ($processId -ne 0) {
            $processName = (Get-Process -Id $processId -ErrorAction Stop).ProcessName
            foreach ($target in $focusTargets.Split(',')) {
                $wanted = $target.Trim()
                if ($wanted -ne '' -and $processName -ieq $wanted) {
                    Write-HelperLog ('skipped-focused ' + $processName)
                    exit 2
                }
            }
        }
    } catch {
        Write-HelperLog ('focus-check-failed ' + $_.Exception.Message)
    }
}

$textNodes = ''
foreach ($line in @($title, $body, $detail)) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $textNodes += '<text>' + (ConvertTo-XmlText $line) + '</text>'
}
if ($textNodes -eq '') { exit 1 }

$attributes = ''
if (-not [string]::IsNullOrWhiteSpace($launch)) {
    $attributes += ' activationType="protocol" launch="' + (ConvertTo-XmlText $launch) + '"'
}
if ($scenario -in @('reminder', 'alarm', 'urgent', 'incoming-call')) {
    $attributes += ' scenario="' + $scenario + '"'
}
$audio = if ($silent) { '<audio silent="true"/>' } else { '' }
$xml = '<toast' + $attributes + '><visual><binding template="ToastGeneric">' + $textNodes + '</binding></visual>' + $audio + '</toast>'

function Show-Toast([string]$appId) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime] | Out-Null
    $document = New-Object Windows.Data.Xml.Dom.XmlDocument
    $document.LoadXml($xml)
    $notification = [Windows.UI.Notifications.ToastNotification]::new($document)
    [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($notification)
}

$summary = ($title, $body, $detail) -join ' / '

try {
    Show-Toast $aumid
    Write-HelperLog ('shown ' + $aumid + ' :: ' + $summary)
    exit 0
} catch {
    $failure = $_.Exception.Message
    Write-HelperLog ('show-failed ' + $aumid + ' :: ' + $failure)
    if (-not [string]::IsNullOrWhiteSpace($fallbackAumid) -and $fallbackAumid -ne $aumid) {
        try {
            Show-Toast $fallbackAumid
            Write-HelperLog ('shown-fallback ' + $fallbackAumid)
            exit 0
        } catch {
            Write-HelperLog ('fallback-failed ' + $_.Exception.Message)
        }
    }
    [Console]::Error.WriteLine('toast failed: ' + $failure)
    exit 1
}

"""docfmt —— 文档格式规则引擎。

面向 DeepSeek Harness 插件使用，也可独立以 CLI 方式调用：

    python docfmt_check.py 报告.docx --json

模块划分：
- model   问题条目与报告数据模型
- util    单位换算、字号名称、文本工具
- norms   内置规范（规范档）与模板提取
- docx_reader / check_docx  Word 文档读取与规则
- check_pptx / check_xlsx   演示文稿与表格规则
- report  人类可读报告渲染
"""

__version__ = "0.1.0"
__all__ = ["__version__"]

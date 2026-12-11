"""Create a compact variation profile shared by paired AI generations."""
import secrets


_VOICE = (
    "业务系统自动通知，措辞短而直接，适合普通员工阅读",
    "内部行政人员手工发送，语气自然但正式，面向全体员工",
    "服务台通知，强调操作步骤，语言简单无技术术语",
    "审批/工单更新，围绕状态和待办，普通员工能理解的业务语言",
    "行政公告，信息完整，措辞平实，不含专业术语",
)

_DENSITY = ("低密度、留白明显", "中等密度、段落与明细混排", "高密度、接近业务工作台")

_VISUAL_CHARACTER = (
    "朴素的传统企业软件",
    "轻微陈旧的遗留系统",
    "克制的现代内部工具",
    "偏文档/表单化的办公系统",
    "偏运维控制台的实用界面",
)

_EMAIL_COMPOSITION = (
    "近似纯文本的单栏正文",
    "摘要、明细、操作入口三段式",
    "内部公告式的标题、段落与列表",
    "业务系统通知式的紧凑表格布局",
    "人工邮件式正文，末尾附简短签名",
)

_PAGE_COMPOSITION = (
    "单栏文档流，操作入口嵌在正文",
    "顶栏加宽内容区，表单属于页面内容的一部分",
    "左侧导航/说明区加右侧工作区",
    "摘要区、明细区、操作区依次排列",
    "窄版固定工作区，边界主要依靠分隔线",
)

_PALETTE = (
    "暖白、石墨灰、暗红小面积强调",
    "冷灰、海军蓝、低饱和青色",
    "米白、墨绿、深棕灰",
    "浅灰、钢蓝、琥珀色状态提示",
    "白色、炭黑、低饱和紫灰",
)

_EMAIL_ACTION = (
    "普通文字链接",
    "小尺寸矩形按钮",
    "明细表中的操作链接",
    "正文末尾的常规矩形按钮",
)


def build_creative_briefs() -> tuple[str, str]:
    """Return concise, coordinated briefs for email and landing page."""
    voice = secrets.choice(_VOICE)
    density = secrets.choice(_DENSITY)
    character = secrets.choice(_VISUAL_CHARACTER)
    palette = secrets.choice(_PALETTE)
    shared = (
        f"- 叙事声音：{voice}\n"
        f"- 信息密度：{density}\n"
        f"- 视觉性格：{character}\n"
        f"- 色彩倾向：{palette}\n"
    )
    email = (
        shared
        + f"- 邮件结构：{secrets.choice(_EMAIL_COMPOSITION)}\n"
        + f"- 操作入口：{secrets.choice(_EMAIL_ACTION)}"
    )
    landing = shared + f"- 页面结构：{secrets.choice(_PAGE_COMPOSITION)}"
    return email, landing


def build_email_brief() -> str:
    return build_creative_briefs()[0]


def build_landing_brief() -> str:
    return build_creative_briefs()[1]

// Simplified Chinese store listing (App Store zh-Hans, Play zh-CN). A native
// rewrite, not a translation; feature names follow
// apps/web/messages/zh.json. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "未成年人请勿饮酒。过量饮酒有害健康，请理性饮酒。";

const description = `Cocktailist 帮你用手头的酒调出一杯鸡尾酒。

把你的酒和原料加进原料柜，就能看到现在就能调的鸡尾酒，以及只差一两种原料就能调出的那些。如果都不合适，让 AI 根据原料柜给出调酒灵感，围绕你现有的酒设计一款全新配方。

【主要功能】
• 原料柜：只需添加一次烈酒、调酒辅料和装饰，每个配方都会显示你有什么、还缺什么。
• 调酒灵感：看看今晚能调什么，其余的交给 AI 调酒灵感。
• 搜索：按名称或原料查找经典与现代鸡尾酒和无酒精饮品，用量和步骤一目了然。
• 收藏与购物清单：收藏喜欢的饮品，并记下接下来要买的东西。
• 各地热门饮品：看看世界各地的人都在点什么。
• 学习与测验：关于烈酒、葡萄酒、啤酒和调酒工具的简短指南，配有测验，检验你的知识。

【为派对主人和调酒师打造】
• 批量调制：按派对或一整壶的分量换算配方，并自动算好稀释量。
• 调酒师模式：营业高峰也能快速搜索，置顶鸡尾酒随手可查，还有与酒吧团队共享的酒单。

【无需注册即可开始】
打开应用就能开始调酒。想在其他设备上使用原料柜和收藏，或与团队共享酒吧酒单时，再登录即可。

Cocktailist 免费使用，没有应用内购买，也没有广告。

${ageLine}`;

export const zh: StoreListing = {
  locale: "zh",
  ageLine,
  releaseNotes:
    "欢迎使用 Cocktailist。把手头的酒加进原料柜，看看能调什么，其余的交给 AI 调酒灵感。感谢你成为我们的首批用户。",
  appStore: {
    locale: "zh-Hans",
    name: "Cocktailist：鸡尾酒配方",
    subtitle: "用现有的酒，调出今晚这一杯",
    keywords: [
      "调酒",
      "调酒师",
      "无酒精",
      "做法",
      "特调",
      "金酒",
      "伏特加",
      "朗姆酒",
      "龙舌兰",
      "威士忌",
      "利口酒",
      "莫吉托",
      "玛格丽特",
      "家庭酒吧",
      "酒谱",
      "教程",
      "白兰地",
      "马天尼",
    ],
    promotionalText:
      "把手头的酒加进原料柜，马上看到今晚能调的鸡尾酒。都不合适？让 AI 根据你的原料柜给出调酒灵感。",
    description,
  },
  play: {
    locale: "zh-CN",
    title: "Cocktailist：鸡尾酒配方",
    shortDescription: "用手头的酒调鸡尾酒，看看今晚能调什么，再从原料柜获取 AI 调酒灵感。",
    fullDescription: description,
  },
  screenshots: {
    captions: [
      "看看今晚能调什么",
      "AI 根据原料柜给出调酒灵感",
      "经典配方，步骤清晰",
      "按名称或原料搜索",
      "按派对人数换算配方",
      "了解烈酒、葡萄酒和调酒工具",
    ],
    featureGraphicLine: "用现有的酒，调出今晚这一杯",
  },
};

// Simplified Chinese store listing (App Store zh-Hans, Play zh-CN). A native
// rewrite, not a translation; feature names follow
// apps/web/messages/zh.json. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "未成年人请勿饮酒。过量饮酒有害健康，请理性饮酒。";

const description = `用现有的酒，调出今晚这一杯。告诉 Cocktailist 你的酒柜里有什么，它会列出你现在就能调的所有鸡尾酒，以及只差一瓶就能调的那些。

原料柜优先
只需添加一次你的酒、软饮和新鲜原料。Cocktailist 会把它们与每个配方逐一比对，不用再翻看今晚调不了的饮品。

根据原料柜的 AI 调酒灵感
配方库里没有合适的？请求调酒灵感，获得只用你手头原料调制的原创配方。

鸡尾酒与无酒精饮品配方
按名称、基酒或原料搜索经典与现代饮品。每个配方都有清晰的用量、步骤、杯具和装饰。收藏喜欢的饮品，把缺少的原料一键加入购物清单。

学习与测验
关于技法、烈酒和吧台基础的短文，配有测验，检验你学到了什么。

为聚会主人和调酒师打造
批量调制功能可将任何配方按派对人数换算，并自动算好稀释量。调酒师模式提供快速搜索，以及你所在酒吧共享的配方清单。

登录是可选的。访客即可使用全部功能，登录后原料柜和收藏会在设备间同步。Cocktailist 免费使用，没有广告，也没有应用内购买。

${ageLine}`;

export const zh: StoreListing = {
  locale: "zh",
  ageLine,
  releaseNotes:
    "欢迎使用 Cocktailist。告诉它你的酒柜里有什么，看看现在能调什么，其余的交给 AI 调酒灵感。干杯！",
  appStore: {
    locale: "zh-Hans",
    name: "Cocktailist：鸡尾酒配方",
    subtitle: "用现有的酒，调出今晚这一杯",
    keywords: [
      "调酒",
      "调酒师",
      "无酒精",
      "饮品",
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
      "微醺",
      "白兰地",
      "马天尼",
    ],
    promotionalText:
      "告诉 Cocktailist 你的酒柜里有什么，马上看到现在能调的鸡尾酒。缺了材料？让 AI 根据你的原料柜给出调酒灵感。",
    description,
  },
  play: {
    locale: "zh-CN",
    title: "Cocktailist：鸡尾酒配方",
    shortDescription: "用手头现有的酒调鸡尾酒，缺的部分交给 AI 调酒灵感。",
    fullDescription: description,
  },
  screenshots: {
    captions: [
      "看看今晚能调什么",
      "AI 根据原料柜给出调酒灵感",
      "经典配方，步骤清晰",
      "按名称或原料搜索",
      "按派对人数换算配方",
      "了解烈酒、葡萄酒和吧台工具",
    ],
    featureGraphicLine: "用现有的酒，调出今晚这一杯",
  },
};

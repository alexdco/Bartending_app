// Japanese store listing (App Store ja, Play ja-JP). A native rewrite, not a
// translation; feature names follow apps/web/messages/ja.json. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "お酒は二十歳になってから。飲酒は適量を。";

const description = `手持ちのお酒で、今夜の一杯を。お手元のボトルを Cocktailist に登録すると、今すぐ作れるカクテルと、あとボトル一本で作れるカクテルがひと目でわかります。

まずはパントリーから
ボトル、割り材、フレッシュな材料を一度登録するだけ。Cocktailist がすべてのレシピと照らし合わせるので、今夜は作れないカクテルを探し回る必要はありません。

パントリーから生まれるAIドリンクアイデア
カタログに合うものがないときは、ドリンクアイデアをリクエスト。手元の材料だけで作るオリジナルレシピを提案します。

カクテルとモクテルのレシピ
定番から現代のカクテルまで、名前、ベースのお酒、材料で検索できます。どのレシピも分量、作り方、グラス、ガーニッシュがはっきりわかります。お気に入りに保存して、足りない材料は買い物リストへそのまま追加できます。

学ぶ・クイズ
テクニック、お酒、バーの基本を短い記事で。クイズで覚えたことを確かめられます。

ホストとバーテンダーのために
「まとめて作る」機能なら、どのレシピもパーティー用の量に変換でき、加水量も自動で計算します。バーテンダーモードでは、すばやい検索と、勤務先のバーで共有するレシピリストが使えます。

ログインは任意です。ゲストでもすべての機能を使え、ログインするとパントリーとお気に入りが端末間で同期されます。Cocktailist は無料で、広告もアプリ内課金もありません。

${ageLine}`;

export const ja: StoreListing = {
  locale: "ja",
  ageLine,
  releaseNotes:
    "Cocktailist へようこそ。お手元のお酒を登録して今すぐ作れるカクテルを見つけ、足りない分はAIのドリンクアイデアで。乾杯！",
  appStore: {
    locale: "ja",
    name: "Cocktailist: カクテルレシピ",
    subtitle: "手持ちのお酒で作れる一杯",
    keywords: [
      "バーテンダー",
      "モクテル",
      "ノンアルコール",
      "宅飲み",
      "家飲み",
      "ジン",
      "ウォッカ",
      "ラム",
      "テキーラ",
      "ウイスキー",
      "ハイボール",
      "リキュール",
      "梅酒",
      "ホームバー",
      "マティーニ",
      "モヒート",
    ],
    promotionalText:
      "お手元のお酒を登録するだけで、今すぐ作れるカクテルがわかります。足りないときは、パントリーからAIがドリンクアイデアを提案します。",
    description,
  },
  play: {
    locale: "ja-JP",
    title: "Cocktailist: カクテルレシピ",
    shortDescription:
      "手持ちのお酒で作れるカクテルがすぐわかる。足りない分はAIのドリンクアイデアで。",
    fullDescription: description,
  },
};

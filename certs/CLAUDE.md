# Study Deck（資格学習アプリ）作業ガイド

最終整理：2026-11-29。2026-08 の開発記録（全2,920行）はローカルに退避した。
- 全文：`C:\Users\tatsu\work\studio\projects\certs-study-deck\handoff-full_20260828.md`
- 見出しと行番号の索引：同フォルダの `handoff-index.md`（**全文は読まず、索引から必要な節だけ開く**）
- 対象資格と順序の唯一の正：同フォルダの `roadmap-plan.md`
- コードのコメントにある「CLAUDE.md 第N節」は、全文の節番号のこと

**このリポジトリは GitHub Pages で一般公開されている。** 計画・個人的な事情・費用などは書かず、上のローカル資料に置く。

作業が終わったら、他の事業でも使える学びを `C:\Users\tatsu\work\studio\knowledge\` に書き足す（ルールは同フォルダの CLAUDE.md）。

---

## 構成

```
michael-803.github.io/
  index.html          BreakinSetBuilder（別アプリ。触らない）
  aws/index.html      /certs/ へのリダイレクト（古いブックマーク用。消さない）
  .nojekyll           消さない（無いと _engine/ が公開されず全アプリが止まる）
  certs/
    index.html        資格一覧。資格を足すときは CERTS 配列に1件追加
    _engine/          全資格で共有。ここを直すと全資格に反映される
      engine.js         単語帳・4択・複数選択・シナリオ・弱点診断・チートシート
      engine-formats.js 順序・マッチング
      engine-pseudo.js  FE/AP 科目B（擬似言語）
      engine-calc.js    計算ドリル（数値を毎回引き直す生成器。features.calc）
      engine-study.js   今日の学習：間隔反復・弱点討伐・ミックス・クエスト（features.study）
      drill-gens.js engine-drill.js  計算タブ：数字を入力して答える・29テーマ×4段階（features.drill）
      mock.js mock.css  模試（タイマー・組み立て・採点・履歴・誤答プール）
      boot.js           ブートと保存項目の定義（PERSIST_DEFAULTS が唯一の定義箇所）
      safe-store.js     Firestore 保存（3層防御）
      custom-store.js cat-editor.js  ユーザー作成資格
      mobile.js         全ページの <head> で読む。iPhone の拡大止め・ホーム画面アプリ判定・「新しい版があります」・解説/次の問題の自動スクロール
      icons/            ホーム画面アイコン（manifest.webmanifest は certs/ 直下）
      cert-status.js    資格ごとの進捗（未着手・学習中・合格済み・保留）。Firestore app/cert-status。ロードマップで編集しトップのバッジに出す
    _tools/           検証スクリプトと作問ルール
    itpass/ fe/ ap/   国家資格
    aws/clf saa soa sap scs/   AWS資格
    custom/           ユーザー作成資格の一覧・作成フロー
    roadmap/          資格ロードマップ管理（取得順・勉強時間・進捗。進捗だけ cert-status.js で共有）
```

各資格フォルダ：`index.html`（ガワ）・`cert.js`（設定・機能トグル・模試設定）・`data.js`（問題とカード）・`mock-exam.html`。
相対パスの深さに注意：`certs/fe/` からは `../_engine/`、`certs/aws/saa/` からは `../../_engine/`。

## データ契約（data.js のグローバル）

`SAMPLE`（カード）・`FC_CATS_DEF`・`QCAT`・`QQ`（4択）・`SCENARIO_Q`・`MULTI_Q`・`ORDER_Q`・`MATCH_Q`・`PSEUDO_Q`・`CHEATSHEETS`。
同じ名前でデータを書けばエンジンは無改造で動く。`QQ` `SCENARIO_Q` 以外は資格によって無い。

保存先は資格ごとに別の Firestore ドキュメント：CLF は `app/notebook`（変更禁止）、他は `app/notebook-<資格ID>`。

## 手順

**資格を足す**：既存の資格フォルダをコピー → `cert.js` の CERT 定義・`features`・処方箋を書き換え → `data.js` を差し替え → `certs/index.html` の CERTS に追加 → 相対パスを確認。エンジンには触らない。

**模試を足す**：`cert.js` に `CERT.mock`（仕様は `_engine/mock.js` 冒頭）→ `features.mock:true` → `mock-exam.html` をコピーし、タイトルと `MockBoot({QQ:QQ, ...})` に渡すバンクを書き換え → `_tools/verify-mock.js` に資格の節を足す。

**作業の前に**：資格の進捗（Firestore `app/cert-status`。この表や index.html の status は当てにしない）を確認する。**合格済み（CLF・ITパスポート）は直さない**。学習中の資格を優先する。

**作問**：`_tools/作問ルール.md` を必ず守る（単語カードは1枚1用語・裏に答えを書かない＝ルール9）。50問ずつのチャンクで作る。試験時間・問題数・配分・合格点は毎回公式の一次情報で確認する（記憶で書かない）。問題はすべて独自作成。

## 検証（コミット前に回す）

```bash
cd certs
node _tools/validate-content.js       # 全資格のコンテンツ検査（件数・ID・作問ルール1〜9）
node _tools/lint-terms.js -v          # 用語カード・用語問題の作り方（答えもれ・複数用語・総称・手がかり語）を一覧
node _tools/verify-custom-engine.js   # 実 engine.js で全資格×全タブを描画
node _tools/verify-mock.js            # 模試の組み立て・配分・採点（全形式）
node _tools/verify-custom.js          # ユーザー作成資格の純関数
node _tools/verify-custom-page.js     # ユーザー作成資格のページ
node _tools/verify-study.js           # 今日の学習・計算ドリル（計算は問題文から独立に検算）
node _tools/verify-drill.js           # 計算タブ（全テーマ×全レベルを別の解き方で検算・採点・テンキー）
node _tools/verify-pseudo.js fe        # 科目B：問題文のコードを実際に実行し、正解が1つだけかを確かめる（--mutate で検査自体の自己テスト）
node _tools/verify-calc-answers.js     # FE 科目A の計算問題：問題文の数値から正解を計算し直す（計算問題を足したら SPEC に1行）
```
`--live` 付きの検証は Firestore の `-dev` 名前空間だけを使い、本番が変わらないことを照合する。

## 今日の学習・計算ドリル（2026-12-02 追加）

今は FE だけで有効。他資格で使うときは、`index.html` に `tab-study`／`tabcontent-study`（中に `study-layout`）と
2ファイルの `<script>`（engine-pseudo の後・boot の前）を足し、`cert.js` に `features.study/calc` と `CERT.study`（表示名・クエスト）を書く。

- SRS は `state.srs['<形式>:<ID>']`。既存の記録関数（`recordAnswer` など・`markKnow`）を包んで相乗りしているので、どのタブで解いても復習日が進む。記録関数を作り替えるときは engine-study.js の `hookRecorders` も見る
- 計算の生成器の `id` は学習記録のキー。振り直さない。生成器を足したら `verify-study.js` の `checks` に独立検算を1つ足す
- 誤答は「よくある間違い方」から作り、解説で1つずつ名指しする（作問ルール6・7）。「1.0000」「0」のような一目で外せる値は引き直す

## 計算タブ（2026-12-10 追加・FE のみ）

四択の計算ドリル（engine-calc.js）とは別物。答えを自分で打ち込む。難易度は 初級・中級・上級（試験レベル）・アポカリプス。
- 問題は `drill-gens.js` の `theme({id, field, name, star, hint, levels:{1..4}})`。各レベルの関数が `{q, type, ans, dp, keys, steps, p}` を返す（仕様は冒頭）。条件に合わない数値なら `null` を返せば引き直す
- テーマを足したら `verify-drill.js` の `expect` に、`p` から**別の解き方で**答えを出す関数を足す（同じ式を写さない）
- 記録は `state.drillStats['<テーマ>:<レベル>']`。テーマ id は振り直さない
- 小数の答えで端数がちょうど5の負の値は、四捨五入の向きが人によって割れるので `isHalf` で引き直す

## 単語帳の画面（2026-12-15 作り替え）

単語帳タブは `fcView` で3画面を切り替える：`pick`（範囲と出し方を選ぶ。カードは出さない）→ `study`（カードとわかる／わからないだけ。✕で戻る、編集・削除は ⋮）→ `done`（1周のまとめ）。
進捗（`fcProgress`・キー設計・シャッフルのトグル）は以前のまま。
学習画面のカードは左右スワイプで判定（`attachSwipe`。指は Touch Events で受ける。iPhone は Pointer Events だと横ドラッグ中に pointercancel が来て戻ってしまう。右＝わかる・左＝わからない、めくらずに判定してよい）。判定はボタン・スワイプ・キーとも `fcAnswer` を通し、`fcUndo`（Z）で1枚戻せる（`fcStats`・SRS・学習ログまで戻す）。今日の学習の単語カードも同じスワイプ。
スマホではタブは1段の横スクロール（端のぼかしは `syncTabFade`）。単語帳の学習中・各問題の途中はタブの列を CSS の `:has()` で隠し、「次へ」を画面下に固定する（app.css 末尾）。
ヘッダー右上のボタンは廃止し、資格名（`a.logo`）を押すと資格一覧へ戻る（2026-12-16）。新しいページを作るときも `mobile.js` と manifest の head 一式を写す。`:hover` は `@media(hover:hover)` に入れる（iPhone でタップ後に残るため）。
トップのバッジは `certs/index.html` の CERTS の `rid` で roadmap/data.js の id と結ぶ。

## 地雷（必ず守る）

1. **ID は固定。** カード・問題の id は振り直さない（学習記録が壊れる）。追加は末尾の連番で
2. **保存はフィールド単位マージ。** `PERSIST_DEFAULTS` に無いフィールドを消す実装にしない
3. **共通エンジンから問題バンクを直接参照しない。** `multiBank()` `orderingBank()` `matchingBank()` `pseudoBank()` 経由にし、`hasFeature()` で絞る。「関数があるか」で判定しない
4. **`const` のバンクは `window` に載らない。** 模試はページから `MockBoot({...})` で実体を渡す
5. **`pools` に新しいバンクを足したら、その形式を模試が採点できるか確認する**（複数選択が必ず誤答になったバグの原因）。順序・マッチングは `kind:'order'` などを忘れない
6. **JS を変えたら `?v=` の版数を上げる。** 本番反映後は古いタブを閉じて開き直す（古いJSが新データを上書きした実例あり）
7. **作問で繰り返した失敗**：正解だけ長い選択肢（ルール6）／難易度が「中」に偏る／図つき20%を宣言だけして数えない／既存と同じ用語を再度書く。書き終えたらその場で数え、難易度は最後に分布を見て付け直す

## 現状（2026-08-28 時点）

| 資格 | 状態 |
|---|---|
| CLF-C02 | 完成（合格済み・復習用） |
| FE | 第1弾完成＋今日の学習・計算ドリル（2026-12-02）＋計算タブ（2026-12-10）＋科目B 70問（2026-12-18） |
| ITパスポート | 合格済み（2026-12 時点。直さない） |
| AP・SAA-C03・SOA-C03・SAP-C02 | 第1弾完成 |
| SCS-C03 | 制作中。第2チャンクまで（模試の母集団106問／目標195問） |
| 情報処理安全確保支援士・システムアーキテクト・DOP-C02 | 未着手（DOP は条件付き） |

**SCS-C03 の次**：シナリオ（IAMポリシーJSON読解を厚く）→ 択一100問・複数選択40問 → 順序・マッチング各20問 → 単語帳150枚・チートシート8本。詳細は全文の §45。

**実ブラウザでの未確認事項**（DOMスタブでは追えない画面操作）が全文の §34 にある。ユーザー作成資格・シャッフル・FE模試の通し受験・タイマー・スマホ表示など。

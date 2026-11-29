# アーキテクチャ学習パズル ER図

## 前提
- データはRDBに保存する（要件11・13の「サーバー不要・ローカルストレージ」からは外れる）
- 部品・章・ステージを追加・編集できるのは、権限を持つユーザー（管理者など）だけ。プレイヤーは遊ぶだけ
- 部品は解放の単位をステージとし、解説カードもステージごとに1枚
- シミュレーション結果はDBに持たない（盤面・ステージ定義・部品パラメータから毎回計算する）

```mermaid
erDiagram
    %% ---------- ユーザー・権限 ----------
    app_user {
        bigint id PK
        string display_name
        bigint role_id FK
        datetime created_at
    }
    app_role {
        bigint id PK
        string code UK "admin / editor / player"
        string name
    }
    permission {
        string code PK "manage_parts / manage_stages / manage_users"
        string name
    }
    role_permission {
        bigint role_id PK,FK
        string permission_code PK,FK
    }

    %% ---------- 部品 ----------
    behavior_kind {
        string code PK "source / processor / balancer / cache / queue（コードで固定）"
        string name
        json params_schema "この動き方に必要なパラメータの形"
    }
    part_type {
        bigint id PK
        string code UK "webserver など"
        string name "一般名"
        string role_text "役割の一行説明"
        string behavior_kind_code FK
        json params "capacity, hitRate, bufferSize など。形は behavior_kind で決まる"
        int monthly_cost "円（架空）"
        int max_outgoing "NULL=制限なし"
        bigint created_by FK
        datetime created_at
        bigint updated_by FK
        datetime updated_at
    }
    part_type_real_example {
        bigint id PK
        bigint part_type_id FK
        string label "EC2 など"
        int sort_order
    }
    part_connection_rule {
        bigint from_part_type_id PK,FK
        bigint to_part_type_id PK,FK
    }

    %% ---------- 章・ステージ ----------
    chapter {
        bigint id PK
        int sort_order UK
        string title
        string description "遊び方・身につくこと"
    }
    traffic_pattern_kind {
        string code PK "constant / spike（コードで固定）"
        string name
        json params_schema
    }
    stage {
        bigint id PK
        bigint chapter_id FK "UK(chapter_id, sort_order)"
        int sort_order "章の中での順番"
        string code UK "表示用 1-1"
        string title
        text story
        int grid_cols
        int grid_rows
        int ticks
        string traffic_pattern_code FK
        json traffic_params "rps / baseRps, peakRps, startTick ..."
        bigint unlock_part_type_id FK "このステージで解放する部品。NULL可"
        bigint preplaced_board_id FK,UK "最初から置いてある構成"
        string status "draft / published"
        int revision
        bigint created_by FK
        datetime created_at
        bigint updated_by FK
        datetime updated_at
    }
    stage_available_part {
        bigint stage_id PK,FK
        bigint part_type_id PK,FK
        int max_count "置いてある分も含めた上限"
    }
    stage_event {
        bigint id PK
        bigint stage_id FK
        int tick
        string event_type "fail"
        bigint target_part_type_id FK "種類で指定する場合"
        int target_count
        bigint target_node_id FK "置いてある部品を名指しする場合"
        int recover_at_tick "NULL=復旧しない"
    }
    goal_kind {
        string code PK "success_rate / success_rate_after_event / max_monthly_cost / require_reach（コードで固定）"
        string name
        string value_type "number / part_type"
    }
    stage_goal {
        bigint stage_id PK,FK
        string goal_kind_code PK,FK
        decimal numeric_value
        bigint target_part_type_id FK "require_reach のとき"
    }
    explanation_card {
        bigint stage_id PK,FK
        string title
        text body
    }
    quiz {
        bigint stage_id PK,FK
        string question
        text explanation
    }
    quiz_choice {
        bigint id PK
        bigint quiz_stage_id FK
        int sort_order
        string text
        boolean is_correct
    }

    %% ---------- 盤面（置いてある構成・テスト用構成・下書き・クリア時の構成） ----------
    board {
        bigint id PK
        string kind "preplaced / check / draft / cleared"
        datetime created_at
    }
    board_node {
        bigint id PK "UK(board_id, id)"
        bigint board_id FK "UK(board_id, col, row)"
        bigint part_type_id FK
        int col
        int row
        boolean locked
    }
    board_edge {
        bigint id PK
        bigint board_id FK "UK(board_id, from_node_id, to_node_id)"
        bigint from_node_id FK "(board_id, from_node_id) → board_node(board_id, id)"
        bigint to_node_id FK "(board_id, to_node_id) → board_node(board_id, id)"
    }
    stage_check {
        bigint id PK
        bigint stage_id FK
        bigint board_id FK,UK
        string expected "clear / fail"
        string note
    }

    %% ---------- プレイヤーの記録 ----------
    user_stage_progress {
        bigint user_id PK,FK
        bigint stage_id PK,FK
        datetime card_seen_at
        datetime cleared_at
        int best_cost
        int cleared_stage_revision
        bigint cleared_board_id FK
    }
    user_draft {
        bigint user_id PK,FK
        bigint stage_id PK,FK
        bigint board_id FK,UK
        datetime updated_at
    }

    app_role ||--o{ app_user : "役割"
    app_role ||--o{ role_permission : ""
    permission ||--o{ role_permission : ""

    behavior_kind ||--o{ part_type : "動き方"
    app_user ||--o{ part_type : "作成・更新"
    part_type ||--o{ part_type_real_example : "実サービス例"
    part_type ||--o{ part_connection_rule : "つなぎ元"
    part_type ||--o{ part_connection_rule : "つなぎ先"

    chapter ||--o{ stage : "含む"
    traffic_pattern_kind ||--o{ stage : "波形"
    part_type |o--o{ stage : "解放"
    board ||--o| stage : "初期配置"
    app_user ||--o{ stage : "作成・更新"
    stage ||--o{ stage_available_part : "使える部品"
    part_type ||--o{ stage_available_part : ""
    stage ||--o{ stage_event : "障害"
    part_type |o--o{ stage_event : "種類指定"
    board_node |o--o{ stage_event : "名指し"
    stage ||--o{ stage_goal : "クリア条件"
    goal_kind ||--o{ stage_goal : ""
    part_type |o--o{ stage_goal : "到達先"
    stage ||--o| explanation_card : "解説"
    stage ||--o| quiz : "クイズ"
    quiz ||--|{ quiz_choice : "選択肢"

    board ||--o{ board_node : ""
    board ||--o{ board_edge : ""
    board_node ||--o{ board_edge : "from"
    board_node ||--o{ board_edge : "to"
    part_type ||--o{ board_node : ""
    stage ||--o{ stage_check : "検証用構成"
    board ||--o| stage_check : ""

    app_user ||--o{ user_stage_progress : ""
    stage ||--o{ user_stage_progress : ""
    board |o--o{ user_stage_progress : "クリア時の構成"
    app_user ||--o{ user_draft : ""
    stage ||--o{ user_draft : ""
    board ||--o| user_draft : ""
```

## 図で表しきれない決まり

### DBの制約で守る
- `board_edge` の両端は同じ盤面の部品：`(board_id, from_node_id)` / `(board_id, to_node_id)` → `board_node(board_id, id)` の複合外部キー
- 障害の対象は「種類で指定（`target_part_type_id` + `target_count`）」と「名指し（`target_node_id`）」のどちらか一方だけ：CHECK制約
- クイズの正解はちょうど1つ：`quiz_choice(quiz_stage_id) WHERE is_correct` の部分ユニークインデックス（「最低1つ」は保存時に検証）
- `stage_goal` の値の型：`goal_kind.value_type` が number なら `numeric_value`、part_type なら `target_part_type_id` だけを入れる

### アプリ側で検証する
- 盤面：線のループ禁止、`part_connection_rule` に沿ったつなぎ方、`max_outgoing` を超えない
- `stage_event.target_node_id` は、そのステージの `preplaced_board_id` に属する部品であること
- `stage_available_part` には、そのステージかそれより前のステージで解放された部品だけを入れる
- `part_type.params` / `stage.traffic_params` は、それぞれの種類の `params_schema` に合っていること
- 部品・章・ステージを書き換えられるのは、`manage_parts` / `manage_stages` の権限を持つユーザーだけ

## 運用ルール
- 「次のステージ」は `(chapter.sort_order, stage.sort_order)` の順に並べたときの次の1つ
- シミュ結果は「盤面・ステージ定義・部品パラメータ・シミュのロジック」で決まる。公開済みステージを変えたら `revision` を上げ、`user_stage_progress.cleared_stage_revision` と比べて古い版でのクリアを区別する
- 公開済みステージで使っている部品のパラメータを変えると、そのステージの結果も変わる。変えるときは新しい部品として登録するか、使っているステージの `revision` も上げる。変えたあとは `stage_check` を流し直す
- 「cache で返った分は、その後ろの部品すべてに届いたものとして扱う」（`require_reach` の判定）
- ステージは JSON での取り込み・書き出しにも対応し、初期データとテストの入力にする（Vitest を DB なしで回せるように）

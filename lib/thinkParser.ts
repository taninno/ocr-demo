/**
 * Thinking モデルの出力から、推論過程（reasoning）と最終テキストを分離する。
 *
 * 次のどちらの形式にも対応する：
 *  1. レスポンスの別フィールド（OpenAI互換の `reasoning_content` / `reasoning` など）
 *  2. 本文中の `<think>...</think>` タグ
 *     - 開始タグが省略され、終了タグ `</think>` だけがある形式
 *     - 出力が途中で切れて終了タグが無い形式（全体を推論過程とみなす）
 */

export type ThinkingSplit = { text: string; reasoning?: string };

const OPEN = /<think(?:ing)?>/i;
const CLOSE = /<\/think(?:ing)?>/i;

export function splitThinking(content: string, reasoningField?: string | null): ThinkingSplit {
  const reasonings: string[] = [];
  if (reasoningField && reasoningField.trim()) reasonings.push(reasoningField.trim());

  let rest = content ?? "";
  for (;;) {
    const close = CLOSE.exec(rest);
    const open = OPEN.exec(rest);
    if (open && (!close || open.index < close.index)) {
      const afterOpen = rest.slice(open.index + open[0].length);
      const innerClose = CLOSE.exec(afterOpen);
      if (!innerClose) {
        // 終了タグが無い：出力が途中で切れたとみなし、以降を推論過程にする
        pushIfAny(reasonings, afterOpen);
        rest = rest.slice(0, open.index);
        break;
      }
      pushIfAny(reasonings, afterOpen.slice(0, innerClose.index));
      rest = rest.slice(0, open.index) + afterOpen.slice(innerClose.index + innerClose[0].length);
      continue;
    }
    if (close) {
      // 開始タグが省略された形式：終了タグより前を推論過程とみなす
      pushIfAny(reasonings, rest.slice(0, close.index));
      rest = rest.slice(close.index + close[0].length);
      continue;
    }
    break;
  }

  const text = stripWrappingFence(rest.trim());
  return reasonings.length > 0 ? { text, reasoning: reasonings.join("\n\n") } : { text };
}

function pushIfAny(arr: string[], s: string) {
  const t = s.trim();
  if (t) arr.push(t);
}

/** 出力全体が ```markdown ... ``` で囲まれている場合は外す */
export function stripWrappingFence(s: string): string {
  const m = /^```(?:markdown|md|text)?[ \t]*\n([\s\S]*?)\n?```$/i.exec(s);
  return m ? m[1].trim() : s;
}

/**
 * Line-based LCS Diff Engine for comparing Raw Input vs Formatted SQL.
 * Bounded for large files so UI stays instantaneous.
 */

const MAX_DIFF_LINES = 600;

export function computeLineDiff(leftText, rightText) {
  const leftLines = (leftText || '').split('\n');
  const rightLines = (rightText || '').split('\n');

  if (leftLines.length > MAX_DIFF_LINES || rightLines.length > MAX_DIFF_LINES) {
    // Fast linear fallback for giant files
    const maxLen = Math.max(leftLines.length, rightLines.length);
    const rows = [];
    let added = 0;
    let removed = 0;
    for (let i = 0; i < maxLen; i += 1) {
      const l = leftLines[i];
      const r = rightLines[i];
      if (l === r) {
        rows.push({ type: 'same', leftNum: i + 1, rightNum: i + 1, leftText: l, rightText: r });
      } else {
        if (l !== undefined) {
          removed += 1;
          rows.push({ type: 'removed', leftNum: i + 1, rightNum: null, leftText: l, rightText: '' });
        }
        if (r !== undefined) {
          added += 1;
          rows.push({ type: 'added', leftNum: null, rightNum: i + 1, leftText: '', rightText: r });
        }
      }
    }
    return { rows, stats: { added, removed, unchanged: rows.filter((x) => x.type === 'same').length } };
  }

  const n = leftLines.length;
  const m = rightLines.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (leftLines[i] === rightLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const rows = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  while (i < n && j < m) {
    if (leftLines[i] === rightLines[j]) {
      rows.push({
        type: 'same',
        leftNum: i + 1,
        rightNum: j + 1,
        leftText: leftLines[i],
        rightText: rightLines[j],
      });
      unchanged += 1;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({
        type: 'removed',
        leftNum: i + 1,
        rightNum: null,
        leftText: leftLines[i],
        rightText: '',
      });
      removed += 1;
      i += 1;
    } else {
      rows.push({
        type: 'added',
        leftNum: null,
        rightNum: j + 1,
        leftText: '',
        rightText: rightLines[j],
      });
      added += 1;
      j += 1;
    }
  }

  while (i < n) {
    rows.push({
      type: 'removed',
      leftNum: i + 1,
      rightNum: null,
      leftText: leftLines[i],
      rightText: '',
    });
    removed += 1;
    i += 1;
  }

  while (j < m) {
    rows.push({
      type: 'added',
      leftNum: null,
      rightNum: j + 1,
      leftText: '',
      rightText: rightLines[j],
    });
    added += 1;
    j += 1;
  }

  return { rows, stats: { added, removed, unchanged } };
}

// CSS背景は通常の画像要素と違い、DOMから直接decode()できない。
// 暗転中に今回画面に出るものだけを同じURLでデコードし、演出時間を上限に待つ。
export function entranceCssArtUrls(root, readStyle = node => getComputedStyle(node)) {
  const urls = new Set();
  for (const node of root.querySelectorAll('.battle-stage, .battle-ally-icon .pixel-portrait, .battle-command-icon')) {
    for (const match of readStyle(node).backgroundImage.matchAll(/url\(\s*(?:"([^"]+)"|'([^']+)'|([^)]*?))\s*\)/g)) {
      const url = match[1] ?? match[2] ?? match[3];
      if (url) urls.add(url);
    }
  }
  return [...urls];
}

export async function prepareEntranceCssArt(root, timeoutMs = 1200, {readStyle, createImage = () => new Image()} = {}) {
  const urls = entranceCssArtUrls(root, readStyle);
  if (!urls.length) return;
  let timer;
  try {
    const decoded = Promise.allSettled(urls.map(async src => {
      const image = createImage();
      image.src = src;
      await image.decode();
    }));
    await Promise.race([decoded, new Promise(resolve => { timer = setTimeout(resolve, timeoutMs); })]);
  } finally {
    clearTimeout(timer);
  }
}

// A continuation is opened only after durable persistence. Retrying a failed
// write cannot replay RNG, damage, rewards or the learning answer.
export function battleCheckpoint({persist, isCurrent, next, onFailure}) {
  let completed = false;
  function retry() {
    if (completed) return;
    let failure;
    try {
      if (!isCurrent()) failure = new Error('別の画面で保存が更新されました。');
      else if (!persist()) failure = new Error('戦闘を保存できませんでした。空き容量を確認してください。');
    } catch (error) { failure = error; }
    if (failure) {
      onFailure(failure, retry, !isCurrent());
      return;
    }
    completed = true;
    return next();
  }
  return retry();
}

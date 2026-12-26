// Public screens agree on the current expedition route. Old standalone runs
// can be inspected/reset, but are not exposed to the current dungeon UI.
export function canResumeWorldExpedition(run) {
  return Boolean(run && !run.challenge && !run.training && run.worldVersion === 2
    && run.worldLayout && run.worldDiscoveryVersion === 1 && run.backpack);
}

export function canResumePublicRun(run) {
  return Boolean(run && !run.training && (run.challenge || canResumeWorldExpedition(run)));
}

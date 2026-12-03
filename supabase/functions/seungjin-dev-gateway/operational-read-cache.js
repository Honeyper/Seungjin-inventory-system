// Keep a single current snapshot and coalesce concurrent reads of the same version.
function versionedSnapshot() {
  let snapshot;
  return async ({ knownVersion, readVersion, readSnapshot }) => {
    const version = await readVersion();
    if (knownVersion !== undefined && knownVersion === version) {
      return { stateVersion: version, unchanged: true };
    }
    if (!snapshot || snapshot.version !== version) {
      const current = { version, pending: Promise.resolve().then(readSnapshot) };
      snapshot = current;
      current.pending.catch(() => {
        if (snapshot === current) snapshot = undefined;
      });
    }
    return { ...(await snapshot.pending), stateVersion: version };
  };
}

function timedSnapshot(maxAgeMs, now) {
  let cached;
  let pending;
  return async ({ freshnessKey, force, readSnapshot }) => {
    if (pending?.key === freshnessKey) return pending.value;
    if (!force && cached?.key === freshnessKey && now() - cached.at < maxAgeMs) {
      return cached.value;
    }
    const current = { key: freshnessKey, value: Promise.resolve().then(readSnapshot) };
    pending = current;
    try {
      const value = await current.value;
      if (pending === current) cached = { key: current.key, at: now(), value };
      return value;
    } finally {
      if (pending === current) pending = undefined;
    }
  };
}

export function createOperationalReadCache({ now = Date.now, backupMaxAgeMs = 60_000 } = {}) {
  return {
    purchaseOrders: versionedSnapshot(),
    backupNotifications: timedSnapshot(backupMaxAgeMs, now)
  };
}

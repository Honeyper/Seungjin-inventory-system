// Keep a single current snapshot and coalesce concurrent reads of the same version.
function versionedSnapshot() {
  let snapshot;
  return async ({ knownVersion, readVersion, readSnapshot }) => {
    const version = await readVersion();
    if (knownVersion !== undefined && knownVersion === version) {
      return { stateVersion: version, unchanged: true };
    }
    if (!snapshot || snapshot.version !== version) {
      const current = { version, pending: Promise.resolve().then(() => readSnapshot(version)) };
      snapshot = current;
      current.pending.catch(() => {
        if (snapshot === current) snapshot = undefined;
      });
    }
    return { ...(await snapshot.pending), stateVersion: version };
  };
}

function dailySnapshot(now) {
  let cached;
  let pending;
  return async ({ force, readSnapshot }) => {
    // D1 and the admin screen both roll over at 09:00 KST (midnight UTC).
    const freshnessKey = new Date(now()).toISOString().slice(0, 10);
    if (pending?.key === freshnessKey) return pending.value;
    if (!force && cached?.key === freshnessKey) {
      return cached.value;
    }
    const current = { key: freshnessKey, value: Promise.resolve().then(readSnapshot) };
    pending = current;
    try {
      const value = await current.value;
      if (pending === current) cached = { key: current.key, value };
      return value;
    } finally {
      if (pending === current) pending = undefined;
    }
  };
}

export function createOperationalReadCache({ now = Date.now } = {}) {
  return {
    purchaseOrders: versionedSnapshot(),
    products: versionedSnapshot(),
    backupNotifications: dailySnapshot(now)
  };
}

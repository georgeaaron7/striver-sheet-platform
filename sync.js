(function () {
  const KEYS = {
    progress: 'recall-a2z-progress-v1',
    notes: 'recall-a2z-notes-v1',
    noteTimes: 'recall-a2z-note-times-v1',
    quickCursor: 'recall-quick-read-cursor-v1',
    quickOrder: 'recall-quick-read-order-v1',
    readerMode: 'recall-reader-mode-v1',
    settingsTime: 'recall-a2z-settings-updated-v1',
    clearedAt: 'recall-a2z-cleared-at-v1'
  };

  const config = window.RECALL_SUPABASE_CONFIG || {};
  const configured = Boolean(
    window.supabase?.createClient &&
    /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url || '') &&
    config.publishableKey &&
    !config.publishableKey.includes('PASTE_YOUR_')
  );
  const client = configured
    ? window.supabase.createClient(config.url, config.publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce'
        }
      })
    : null;

  let session = null;
  let initialized = false;
  let applyingRemote = false;
  let syncTimer = null;
  let syncPromise = null;
  let onDataChanged = () => {};

  const authButton = () => document.querySelector('#auth-button');
  const syncStatus = () => document.querySelector('#sync-status');

  function parse(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  function numericSetting(key) {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) ? value : 0;
  }

  function setStatus(message, state = '') {
    const node = syncStatus();
    if (!node) return;
    node.textContent = message;
    node.dataset.state = state;
  }

  function renderAccount() {
    const button = authButton();
    if (!button) return;
    if (!configured) {
      button.textContent = 'Sync setup needed';
      button.disabled = true;
      button.title = 'Add the Supabase publishable key in supabase-config.js';
      setStatus('Local only', 'local');
      return;
    }
    button.disabled = false;
    if (session?.user) {
      button.textContent = 'Sign out';
      button.title = session.user.email || 'Signed in';
      setStatus(session.user.email || 'Google account', 'ready');
    } else {
      button.textContent = 'Sync with Google';
      button.title = 'Sign in to sync progress across devices';
      setStatus('Local only', 'local');
    }
  }

  function recordStamp(record) {
    return Number(record?._updatedAt || record?.lastReviewed || record?.lastQuickRead || 0);
  }

  function mergeProgress(localProgress = {}, remoteProgress = {}) {
    const merged = {};
    const ids = new Set([...Object.keys(localProgress), ...Object.keys(remoteProgress)]);
    ids.forEach(id => {
      const local = localProgress[id];
      const remote = remoteProgress[id];
      if (remote === undefined) merged[id] = local;
      else if (local === undefined) merged[id] = remote;
      else merged[id] = recordStamp(local) > recordStamp(remote) ? local : remote;
    });
    return merged;
  }

  function mergeNotes(localData, remoteData) {
    const localNotes = localData.notes || {};
    const remoteNotes = remoteData.notes || {};
    const localTimes = localData.noteUpdatedAt || {};
    const remoteTimes = remoteData.noteUpdatedAt || {};
    const notes = {};
    const noteUpdatedAt = {};
    const ids = new Set([...Object.keys(localNotes), ...Object.keys(remoteNotes)]);
    ids.forEach(id => {
      const localExists = Object.prototype.hasOwnProperty.call(localNotes, id);
      const remoteExists = Object.prototype.hasOwnProperty.call(remoteNotes, id);
      const localTime = Number(localTimes[id] || 0);
      const remoteTime = Number(remoteTimes[id] || 0);
      const useLocal = !remoteExists || (localExists && localTime > remoteTime) || (!remoteNotes[id] && Boolean(localNotes[id]) && localTime === remoteTime);
      notes[id] = useLocal ? localNotes[id] : remoteNotes[id];
      noteUpdatedAt[id] = useLocal ? localTime : remoteTime;
    });
    return {notes, noteUpdatedAt};
  }

  function gatherLocalData() {
    return {
      version: 1,
      clearedAt: numericSetting(KEYS.clearedAt),
      progress: parse(KEYS.progress, {}),
      notes: parse(KEYS.notes, {}),
      noteUpdatedAt: parse(KEYS.noteTimes, {}),
      settings: {
        quickCursor: numericSetting(KEYS.quickCursor),
        quickOrder: parse(KEYS.quickOrder, []),
        readerMode: localStorage.getItem(KEYS.readerMode) || 'reader',
        updatedAt: numericSetting(KEYS.settingsTime)
      }
    };
  }

  function mergeData(localData, remoteData) {
    const mergedNotes = mergeNotes(localData, remoteData);
    const clearedAt = Math.max(Number(localData.clearedAt || 0), Number(remoteData.clearedAt || 0));
    const progress = mergeProgress(localData.progress, remoteData.progress);
    if (clearedAt) {
      Object.keys(progress).forEach(id => { if (recordStamp(progress[id]) <= clearedAt) delete progress[id]; });
      Object.keys(mergedNotes.notes).forEach(id => {
        if (Number(mergedNotes.noteUpdatedAt[id] || 0) <= clearedAt) {
          delete mergedNotes.notes[id];
          delete mergedNotes.noteUpdatedAt[id];
        }
      });
    }
    const localSettings = localData.settings || {};
    const remoteSettings = remoteData.settings || {};
    const settings = Number(localSettings.updatedAt || 0) > Number(remoteSettings.updatedAt || 0)
      ? localSettings
      : {...localSettings, ...remoteSettings};
    return {
      version: 1,
      clearedAt,
      progress,
      notes: mergedNotes.notes,
      noteUpdatedAt: mergedNotes.noteUpdatedAt,
      settings
    };
  }

  function applyData(data) {
    applyingRemote = true;
    try {
      localStorage.setItem(KEYS.progress, JSON.stringify(data.progress || {}));
      localStorage.setItem(KEYS.clearedAt, String(Number(data.clearedAt || 0)));
      localStorage.setItem(KEYS.notes, JSON.stringify(data.notes || {}));
      localStorage.setItem(KEYS.noteTimes, JSON.stringify(data.noteUpdatedAt || {}));
      const settings = data.settings || {};
      localStorage.setItem(KEYS.quickCursor, String(Number(settings.quickCursor || 0)));
      localStorage.setItem(KEYS.quickOrder, JSON.stringify(settings.quickOrder || []));
      localStorage.setItem(KEYS.readerMode, settings.readerMode === 'library' ? 'library' : 'reader');
      localStorage.setItem(KEYS.settingsTime, String(Number(settings.updatedAt || 0)));
      onDataChanged();
    } finally {
      applyingRemote = false;
    }
  }

  async function upload(data = gatherLocalData()) {
    if (!client || !session?.user) return;
    if (!navigator.onLine) {
      setStatus('Offline · saved locally', 'offline');
      return;
    }
    setStatus('Syncing…', 'syncing');
    const {error} = await client.from('user_sync').upsert({
      user_id: session.user.id,
      data,
      updated_at: new Date().toISOString()
    }, {onConflict: 'user_id'});
    if (error) throw error;
    setStatus('Up to date', 'ready');
  }

  async function hydrateFromCloud() {
    if (!client || !session?.user || syncPromise) return syncPromise;
    syncPromise = (async () => {
      try {
        setStatus('Loading progress…', 'syncing');
        const {data: row, error} = await client
          .from('user_sync')
          .select('data')
          .eq('user_id', session.user.id)
          .maybeSingle();
        if (error) throw error;
        const localData = gatherLocalData();
        if (!row?.data) {
          await upload(localData);
          return;
        }
        const merged = mergeData(localData, row.data);
        applyData(merged);
        await upload(merged);
      } catch (error) {
        console.error('Progress sync failed:', error);
        setStatus(error.message?.includes('user_sync') ? 'Run the sync database setup' : 'Sync needs attention', 'error');
      } finally {
        syncPromise = null;
      }
    })();
    return syncPromise;
  }

  function queue() {
    if (applyingRemote || !session?.user) return;
    clearTimeout(syncTimer);
    setStatus(navigator.onLine ? 'Saving…' : 'Offline · saved locally', navigator.onLine ? 'syncing' : 'offline');
    syncTimer = setTimeout(() => {
      upload().catch(error => {
        console.error('Progress sync failed:', error);
        setStatus('Sync needs attention', 'error');
      });
    }, 700);
  }

  function markSettingsChanged() {
    localStorage.setItem(KEYS.settingsTime, String(Date.now()));
    queue();
  }

  function markNoteChanged(problemId) {
    const times = parse(KEYS.noteTimes, {});
    times[problemId] = Date.now();
    localStorage.setItem(KEYS.noteTimes, JSON.stringify(times));
    queue();
  }

  async function handleSession(nextSession) {
    session = nextSession || null;
    renderAccount();
    if (session?.user) await hydrateFromCloud();
  }

  async function toggleAuth() {
    if (!client) return;
    if (session?.user) {
      await client.auth.signOut();
      return;
    }
    setStatus('Opening Google…', 'syncing');
    const {error} = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {prompt: 'select_account'}
      }
    });
    if (error) {
      console.error('Google sign-in failed:', error);
      setStatus('Sign-in failed', 'error');
    }
  }

  async function init(options = {}) {
    if (initialized) return;
    initialized = true;
    onDataChanged = options.onDataChanged || onDataChanged;
    authButton()?.addEventListener('click', () => toggleAuth());
    renderAccount();
    if (!client) return;
    client.auth.onAuthStateChange((_event, nextSession) => {
      setTimeout(() => handleSession(nextSession), 0);
    });
    const {data, error} = await client.auth.getSession();
    if (error) {
      console.error('Could not restore the Supabase session:', error);
      setStatus('Sign-in needs attention', 'error');
      return;
    }
    await handleSession(data.session);
    window.addEventListener('online', () => {
      if (session?.user) queue();
    });
    window.addEventListener('offline', () => setStatus('Offline · saved locally', 'offline'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && session?.user) hydrateFromCloud();
    });
  }

  window.recallSync = {
    init,
    queue,
    markSettingsChanged,
    markNoteChanged,
    isSignedIn: () => Boolean(session?.user)
  };
})();

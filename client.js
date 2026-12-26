window.__ModuleLoader__.load({
  id: 'dsh-memory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const styles = {
      page: { maxWidth: 760, width: '100%', padding: '8px 4px 28px', boxSizing: 'border-box' },
      title: { margin: '0 0 6px', fontSize: 22, fontWeight: 650 },
      subtitle: { margin: '0 0 12px', fontSize: 14, lineHeight: 1.55, opacity: 0.86 },
      note: { margin: '0 0 8px', fontSize: 12.5, lineHeight: 1.55, opacity: 0.72 },
      warn: { margin: '8px 0', fontSize: 12.5, lineHeight: 1.5, opacity: 0.9 },
      card: { border: '1px solid rgba(128,128,128,0.32)', borderRadius: 10, padding: 16, marginTop: 16 },
      heading: { margin: '0 0 6px', fontSize: 15.5, fontWeight: 600 },
      hint: { display: 'block', margin: '4px 0 0', fontSize: 12, lineHeight: 1.5, opacity: 0.68 },
      field: { display: 'block', marginTop: 14 },
      label: { display: 'block', marginBottom: 4, fontSize: 12.5, fontWeight: 550 },
      input: {
        width: '100%', boxSizing: 'border-box', padding: '8px 9px', color: 'inherit',
        background: 'transparent', border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7,
        font: 'inherit', fontSize: 13, outline: 'none',
      },
      checkRow: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, fontSize: 13 },
      actions: { display: 'flex', gap: 8, marginTop: 16 },
      button: {
        padding: '7px 12px', color: 'inherit', background: 'rgba(128,128,128,0.14)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap',
      },
      keyRow: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
      credentialLine: { display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12.5, opacity: 0.82 },
      dot: { width: 7, height: 7, borderRadius: 99, display: 'inline-block', flex: '0 0 auto' },
      notice: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5 },
      error: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5, opacity: 0.9 },
    }

    const NS = 'dsh-memory'
    const ENTRY_ID = 'dsh-memory'
    const CREDENTIAL_REF = 'DSH_MEMORY_API_KEY'
    const DEFAULT_BASE_URL = 'https://api.deepseek.com'
    const DEFAULT_MODEL = 'deepseek-chat'

    const dictionaries = {
      en: {
        nav: 'Memory',
        title: 'Workspace memory',
        subtitle: 'A local, persistent memory shared by sessions in the same DSH workspace. It never reads other agents\' memory files.',
        localNote: 'Memory is stored on this computer under DSH_HOME/storages/dsh-memory. It stays on disk and is never uploaded by the plugin.',
        boundaryNote: 'Only sessions created after this plugin was first installed can use memory. Sessions created earlier are intentionally ignored.',
        modelHeading: 'Memory model',
        modelNote: 'An OpenAI-compatible chat completions endpoint writes automatic memories. Search and manual saves work without a model or API key.',
        baseUrlLabel: 'API base URL',
        baseUrlHint: 'For example https://api.deepseek.com — /chat/completions is appended when missing.',
        modelLabel: 'Model',
        modelHint: 'Used only for automatic memory summaries.',
        autoLabel: 'Automatically summarize new conversation',
        autoHint: 'Runs after a turn stops. Requires an API key below; changes apply to the next turn.',
        apiKeyLabel: 'API key',
        apiKeyPlaceholder: 'Paste an API key',
        apiKeyHint: 'Kept in DSH Credentials under DSH_MEMORY_API_KEY. The value is never shown again and is not a plain config field.',
        apiKeyConfigured: 'API key is configured',
        apiKeyMissing: 'No API key is configured',
        apiKeySave: 'Save key',
        apiKeyRemove: 'Remove key',
        apiKeySaved: 'API key saved.',
        apiKeyRemoved: 'API key removed.',
        apiKeyEmpty: 'Enter an API key first.',
        apiKeyUnknown: 'Could not read the credential status.',
        save: 'Save settings',
        saved: 'Settings saved.',
        saveFailed: 'The settings were not saved.',
        loading: 'Loading settings…',
        unavailable: 'These settings are unavailable in the current profile.',
        readOnly: 'These settings are read-only in this window.',
      },
      zh: {
        nav: '记忆',
        title: '工作区记忆',
        subtitle: '同一 DSH 工作区内的会话共享的本地持久记忆。不会读取其他 agent 的记忆文件。',
        localNote: '记忆保存在这台电脑的 DSH_HOME/storages/dsh-memory 下，只留在本地磁盘，本插件不会上传。',
        boundaryNote: '只有首次安装本插件之后创建的会话才能使用记忆；更早创建的会话会被明确忽略。',
        modelHeading: '记忆模型',
        modelNote: '兼容 OpenAI 的 chat completions 接口可自动写入记忆。搜索和手动保存不需要模型或 API Key。',
        baseUrlLabel: 'API 地址',
        baseUrlHint: '例如 https://api.deepseek.com；缺少 /chat/completions 时会自动补上。',
        modelLabel: '模型',
        modelHint: '仅用于自动记忆摘要。',
        autoLabel: '自动总结新对话',
        autoHint: '在每轮对话结束后运行，需要下方配置 API Key。',
        apiKeyLabel: 'API Key',
        apiKeyPlaceholder: '粘贴 API Key',
        apiKeyHint: '保存在 DSH 凭据系统的 DSH_MEMORY_API_KEY 下，之后不会回显，也不会写入普通配置文件。',
        apiKeyConfigured: 'API Key 已配置',
        apiKeyMissing: '尚未配置 API Key',
        apiKeySave: '保存 Key',
        apiKeyRemove: '移除 Key',
        apiKeySaved: 'API Key 已保存。',
        apiKeyRemoved: 'API Key 已移除。',
        apiKeyEmpty: '请先输入 API Key。',
        apiKeyUnknown: '无法读取凭据状态。',
        save: '保存设置',
        saved: '设置已保存。',
        saveFailed: '设置未能保存。',
        loading: '正在读取设置…',
        unavailable: '当前配置中无法使用这些设置。',
        readOnly: '当前窗口中的设置为只读。',
      },
    }

    function messageOf(response, fallback) {
      return response?.error?.message || response?.error?.code || fallback
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.credentials', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries))
        const t = ctx.locale.bind(NS)
        const form = ctx.configForms.get(ENTRY_ID)

        function MemorySettings() {
          const [snapshot, setSnapshot] = useState(() => form.getSnapshot())
          const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL)
          const [model, setModel] = useState(DEFAULT_MODEL)
          const [autoSummarize, setAutoSummarize] = useState(true)
          const [apiKey, setApiKey] = useState('')
          const [credential, setCredential] = useState(null)
          const [credentialError, setCredentialError] = useState('')
          const [busy, setBusy] = useState(false)
          const [keyBusy, setKeyBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          useEffect(() => form.subscribe(() => setSnapshot(form.getSnapshot())), [])
          useEffect(() => {
            if (snapshot.status !== 'ready' || !snapshot.value) return
            const value = snapshot.value
            setBaseUrl(typeof value.baseUrl === 'string' && value.baseUrl ? value.baseUrl : DEFAULT_BASE_URL)
            setModel(typeof value.model === 'string' && value.model ? value.model : DEFAULT_MODEL)
            setAutoSummarize(value.autoSummarize !== false)
          }, [snapshot.status, snapshot.revision])

          async function refreshCredential() {
            try {
              const response = await ctx.remote.credentials.describe([CREDENTIAL_REF])
              if (response?.ok) {
                setCredential(response.value?.[CREDENTIAL_REF] ?? null)
                setCredentialError('')
              } else {
                setCredentialError(messageOf(response, t('apiKeyUnknown')))
              }
            } catch (caught) {
              setCredentialError(caught?.message || t('apiKeyUnknown'))
            }
          }

          useEffect(() => {
            let alive = true
            ctx.remote.credentials.describe([CREDENTIAL_REF]).then(response => {
              if (!alive) return
              if (response?.ok) {
                setCredential(response.value?.[CREDENTIAL_REF] ?? null)
                setCredentialError('')
              } else {
                setCredentialError(messageOf(response, t('apiKeyUnknown')))
              }
            }).catch(caught => {
              if (alive) setCredentialError(caught?.message || t('apiKeyUnknown'))
            })
            const off = ctx.remote.$on?.('credentials/reference-updated', ref => {
              if (ref === CREDENTIAL_REF) void refreshCredential()
            })
            return () => {
              alive = false
              try { off?.() } catch {}
            }
          }, [])

          const settingsReady = snapshot.status === 'ready'
          const disabled = busy || keyBusy || !settingsReady || snapshot.writable === false

          async function saveSettings() {
            setBusy(true)
            setNotice('')
            setError('')
            try {
              const ok = await form.mutate([
                { op: 'set', path: ['baseUrl'], value: baseUrl.trim() || DEFAULT_BASE_URL },
                { op: 'set', path: ['model'], value: model.trim() || DEFAULT_MODEL },
                { op: 'set', path: ['autoSummarize'], value: Boolean(autoSummarize) },
              ])
              if (ok) setNotice(t('saved'))
              else setError(t('saveFailed'))
            } catch (caught) {
              setError(caught?.message || t('saveFailed'))
            } finally {
              setBusy(false)
            }
          }

          async function saveApiKey() {
            if (!apiKey.trim()) {
              setError(t('apiKeyEmpty'))
              return
            }
            setKeyBusy(true)
            setNotice('')
            setError('')
            try {
              const response = await ctx.remote.credentials.set(CREDENTIAL_REF, apiKey.trim())
              if (response?.ok) {
                setApiKey('')
                setNotice(t('apiKeySaved'))
                await refreshCredential()
              } else {
                setError(messageOf(response, t('saveFailed')))
              }
            } catch (caught) {
              setError(caught?.message || t('saveFailed'))
            } finally {
              setKeyBusy(false)
            }
          }

          async function removeApiKey() {
            setKeyBusy(true)
            setNotice('')
            setError('')
            try {
              const response = await ctx.remote.credentials.unset(CREDENTIAL_REF)
              if (response?.ok !== false) {
                setNotice(t('apiKeyRemoved'))
                await refreshCredential()
              } else {
                setError(messageOf(response, t('saveFailed')))
              }
            } catch (caught) {
              setError(caught?.message || t('saveFailed'))
            } finally {
              setKeyBusy(false)
            }
          }

          const s = styles
          const inputStyle = { ...s.input, opacity: disabled ? 0.6 : 1 }

          return h('div', { style: s.page },
            h('h2', { style: s.title }, t('title')),
            h('p', { style: s.subtitle }, t('subtitle')),
            h('div', { style: s.note }, t('localNote')),
            h('div', { style: s.note }, t('boundaryNote')),

            snapshot.status === 'loading' && h('div', { style: s.note }, t('loading')),
            snapshot.status === 'unavailable' && h('div', { style: s.warn }, t('unavailable')),
            snapshot.status === 'ready' && snapshot.writable === false && h('div', { style: s.warn }, t('readOnly')),

            h('div', { style: s.card },
              h('h3', { style: s.heading }, t('modelHeading')),
              h('p', { style: s.hint }, t('modelNote')),
              h('label', { style: s.field },
                h('span', { style: s.label }, t('baseUrlLabel')),
                h('input', {
                  style: inputStyle,
                  type: 'url',
                  value: baseUrl,
                  disabled,
                  spellCheck: false,
                  autoCapitalize: 'off',
                  autoCorrect: 'off',
                  placeholder: DEFAULT_BASE_URL,
                  onChange: event => setBaseUrl(event.target.value),
                }),
                h('span', { style: s.hint }, t('baseUrlHint')),
              ),
              h('label', { style: s.field },
                h('span', { style: s.label }, t('modelLabel')),
                h('input', {
                  style: inputStyle,
                  type: 'text',
                  value: model,
                  disabled,
                  spellCheck: false,
                  placeholder: DEFAULT_MODEL,
                  onChange: event => setModel(event.target.value),
                }),
                h('span', { style: s.hint }, t('modelHint')),
              ),
              h('label', { style: s.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: autoSummarize,
                  disabled,
                  onChange: event => setAutoSummarize(event.target.checked),
                }),
                h('span', {}, t('autoLabel')),
              ),
              h('div', { style: s.hint }, t('autoHint')),
              h('div', { style: s.actions },
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: disabled ? 0.55 : 1 },
                  disabled,
                  onClick: saveSettings,
                }, busy ? '…' : t('save')),
              ),
            ),

            h('div', { style: s.card },
              h('h3', { style: s.heading }, t('apiKeyLabel')),
              h('p', { style: s.hint }, t('apiKeyHint')),
              h('div', { style: s.keyRow },
                h('input', {
                  style: { ...s.input, flex: '1 1 200px', minWidth: 0 },
                  type: 'password',
                  value: apiKey,
                  disabled: keyBusy || !settingsReady,
                  placeholder: t('apiKeyPlaceholder'),
                  autoComplete: 'off',
                  onChange: event => setApiKey(event.target.value),
                  onKeyDown: event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void saveApiKey()
                    }
                  },
                }),
                h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: keyBusy ? 0.55 : 1 },
                  disabled: keyBusy || !apiKey.trim(),
                  onClick: saveApiKey,
                }, t('apiKeySave')),
                credential?.configured && h('button', {
                  type: 'button',
                  style: { ...s.button, opacity: keyBusy ? 0.55 : 1 },
                  disabled: keyBusy,
                  onClick: removeApiKey,
                }, t('apiKeyRemove')),
              ),
              h('div', { style: s.credentialLine },
                h('span', { style: { ...s.dot, background: credential?.configured ? '#2f9e44' : '#999' } }),
                h('span', {}, credential?.configured
                  ? `${t('apiKeyConfigured')}${credential.masked ? ` · ${credential.masked}` : ''}`
                  : t('apiKeyMissing')),
              ),
              credentialError && h('div', { style: s.warn }, credentialError),
            ),

            (notice || error) && h('div', { style: error ? s.error : s.notice, role: 'status' }, error || notice),
          )
        }

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-memory',
          order: 60,
          label: () => t('nav'),
        }, MemorySettings))
      },
    }
  },
})

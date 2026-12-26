window.__ModuleLoader__.load({
  id: '@rgdsgz/dsh-memory',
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
      checkRow: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, fontSize: 13 },
      actions: { display: 'flex', gap: 8, marginTop: 16 },
      button: {
        padding: '7px 12px', color: 'inherit', background: 'rgba(128,128,128,0.14)',
        border: '1px solid rgba(128,128,128,0.45)', borderRadius: 7, font: 'inherit',
        fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap',
      },
      notice: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5 },
      error: { marginTop: 14, fontSize: 12.5, lineHeight: 1.5, opacity: 0.9 },
    }

    const NS = 'dsh-memory'
    const ENTRY_ID = 'dsh-memory'

    const dictionaries = {
      en: {
        nav: 'Memory',
        title: 'Workspace memory',
        subtitle: 'A local, persistent memory shared by sessions in the same DSH workspace. It never reads other agents\' memory files.',
        localNote: 'Memory is stored on this computer under DSH_HOME/storages/dsh-memory. It stays on disk and is never uploaded by the plugin.',
        boundaryNote: 'Only sessions created after this plugin was first installed can use memory. Sessions created earlier are intentionally ignored.',
        modelHeading: 'Memory model',
        modelNote: 'Automatic summaries use the current session’s model through DSH’s own LLM service. No API key needs to be configured here; search and manual saves do not call a model.',
        autoLabel: 'Automatically summarize new conversation',
        autoHint: 'Runs after each turn using the current session model. Changes apply to the next turn.',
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
        modelNote: '自动摘要通过 DSH 的模型服务使用当前会话的模型，这里不需要填写 API Key。搜索和手动保存不调用模型。',
        autoLabel: '自动总结新对话',
        autoHint: '每轮对话结束后用当前会话的模型自动总结，修改在下一轮生效。',
        save: '保存设置',
        saved: '设置已保存。',
        saveFailed: '设置未能保存。',
        loading: '正在读取设置…',
        unavailable: '当前配置中无法使用这些设置。',
        readOnly: '当前窗口中的设置为只读。',
      },
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries))
        const t = ctx.locale.bind(NS)
        const form = ctx.configForms.get(ENTRY_ID)

        function MemorySettings() {
          const [snapshot, setSnapshot] = useState(() => form.getSnapshot())
          const [autoSummarize, setAutoSummarize] = useState(true)
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          useEffect(() => form.subscribe(() => setSnapshot(form.getSnapshot())), [])
          useEffect(() => {
            if (snapshot.status !== 'ready' || !snapshot.value) return
            setAutoSummarize(snapshot.value.autoSummarize !== false)
          }, [snapshot.status, snapshot.revision])

          const settingsReady = snapshot.status === 'ready'
          const disabled = busy || !settingsReady || snapshot.writable === false

          async function saveSettings() {
            setBusy(true)
            setNotice('')
            setError('')
            try {
              const ok = await form.mutate([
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

          const s = styles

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

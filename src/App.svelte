<script lang="ts">
  import { onMount } from 'svelte'
  import EditorCanvas from './components/EditorCanvas.svelte'
  import LayersPanel from './components/LayersPanel.svelte'
  import Toolbar from './components/Toolbar.svelte'
  import { editor } from './lib/editor.svelte'
  import { firstImageFile, loadPhoto, PhotoLoadError } from './lib/photo/loadPhoto'
  import { autosaver, restoreSession } from './lib/session/session'

  let error: string | null = $state(null)
  let loading = $state(false)
  /** True at startup, until the saved session (if any) is back. */
  let restoring = $state(true)
  let dragDepth = $state(0)
  /** Phone layout only: whether the layers bottom sheet is open. */
  let layersOpen = $state(false)
  let fileInput: HTMLInputElement

  const toast = $derived(error ?? editor.message)

  // Hide informational messages after a few seconds.
  $effect(() => {
    if (!editor.message) return
    const t = setTimeout(() => (editor.message = null), 3000)
    return () => clearTimeout(t)
  })

  // Save whenever anything in the session changes.
  $effect(() => {
    if (!editor.photo) return
    editor.sessionState()
    autosaver.schedule()
  })

  async function restore() {
    try {
      await restoreSession()
    } catch (e) {
      console.error(e)
      error = "Couldn't restore your last session."
    } finally {
      restoring = false
    }
  }

  function dismissToast() {
    error = null
    editor.message = null
  }

  async function open(file: File) {
    if (restoring) return
    if (editor.hasShapes() && !confirm('Start over with a new photo? Your shapes will be cleared.')) return
    error = null
    loading = true
    try {
      editor.setPhoto(await loadPhoto(file))
      layersOpen = false
    } catch (e) {
      error = e instanceof PhotoLoadError ? e.message : "Couldn't open that photo."
    } finally {
      loading = false
    }
  }

  function choose() {
    fileInput.click()
  }

  function onFileChosen(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    // Reset so choosing the same file again still fires a change.
    input.value = ''
    if (file) open(file)
  }

  function hasFiles(e: DragEvent) {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files')
  }

  function isTyping(target: EventTarget | null) {
    return (
      target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    )
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!editor.photo || isTyping(e.target)) return
    const mod = e.metaKey || e.ctrlKey
    const key = e.key.toLowerCase()

    if (mod && key === 'z') {
      e.preventDefault()
      if (e.shiftKey) editor.redo()
      else editor.undo()
    } else if (mod && key === 'y') {
      e.preventDefault()
      editor.redo()
    } else if (mod || e.altKey) {
      return
    } else if (e.key === 'Enter') {
      if (editor.draft.length) editor.closeDraft()
    } else if (e.key === 'Escape') {
      if (editor.pickingLayerId) editor.cancelPicking()
      else if (editor.draft.length) editor.cancelDraft()
      else if (editor.selectedCorner !== null) editor.selectCorner(null)
      else editor.selectShape(null)
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      if (editor.draft.length) {
        e.preventDefault()
        editor.undo()
      } else if (editor.selectedShapeId && !editor.pickingLayerId) {
        e.preventDefault()
        if (editor.selectedCorner !== null) editor.removeSelectedCorner()
        else editor.deleteSelected()
      }
    } else if (key === 'v') {
      editor.setTool('select')
    } else if (key === 'p') {
      editor.setTool('polygon')
    } else if (key === 'f') {
      editor.setTool('freehand')
    } else if (key === 'h') {
      editor.setTool('hand')
    }
  }

  onMount(() => {
    restore()
    // Phones can discard a hidden page without warning, so save right away.
    const onHide = () => {
      if (document.visibilityState === 'hidden') autosaver.flush()
    }
    const onPageHide = () => autosaver.flush()
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth++
    }
    const onDragOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDragLeave = (e: DragEvent) => {
      if (hasFiles(e)) dragDepth = Math.max(0, dragDepth - 1)
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth = 0
      const file = firstImageFile(e.dataTransfer)
      if (file) open(file)
      else error = "That file isn't an image."
    }
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return
      const file = firstImageFile(e.clipboardData)
      if (file) {
        e.preventDefault()
        open(file)
      }
    }
    // Stop iOS Safari from zooming the whole page on pinch outside the canvas.
    const blockPageZoom = (e: Event) => e.preventDefault()

    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('gesturestart', blockPageZoom)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('gesturestart', blockPageZoom)
    }
  })
</script>

<input bind:this={fileInput} type="file" accept="image/*" hidden onchange={onFileChosen} />

<div class="app" class:editing={editor.photo !== null}>
  <header>
    <div class="brand">
      <img src="./favicon.svg" alt="" width="22" height="22" />
      <span>Sketchbelt</span>
    </div>
    {#if editor.photo}
      <button type="button" class="secondary" onclick={choose} disabled={loading}>New photo</button>
    {/if}
  </header>

  <main>
    {#if editor.photo}
      <EditorCanvas photo={editor.photo} />
    {:else if !restoring}
      <div class="empty">
        <img src="./favicon.svg" alt="" width="64" height="64" />
        <h1>Start with a photo</h1>
        <p>Block in its big shapes, then draw it on paper.</p>
        <button type="button" class="primary" onclick={choose} disabled={loading}>
          {loading ? 'Opening…' : 'Choose photo'}
        </button>
        <p class="hint">or drop or paste an image here</p>
      </div>
    {/if}

    {#if dragDepth > 0}
      <div class="drop-overlay">Drop to open</div>
    {/if}

    {#if toast}
      <div class="toast" class:error={error !== null} role="alert">
        <span>{toast}</span>
        <button type="button" onclick={dismissToast} aria-label="Dismiss">×</button>
      </div>
    {/if}
  </main>

  {#if editor.photo}
    <div class="tools">
      <Toolbar bind:layersOpen />
    </div>
    <aside class="layers" class:open={layersOpen}>
      <LayersPanel onclose={() => (layersOpen = false)} onpick={() => (layersOpen = false)} />
    </aside>
  {/if}
</div>

<style>
  /* Phone (portrait): header, canvas, bottom toolbar; layers slide up as a sheet. */
  .app {
    position: relative;
    height: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'header'
      'main'
      'tools';
  }

  header {
    grid-area: header;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: calc(8px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) 8px
      calc(12px + env(safe-area-inset-left));
    background: var(--panel);
    border-bottom: 1px solid rgb(255 255 255 / 0.06);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 600;
  }

  main {
    grid-area: main;
    position: relative;
    min-height: 0;
  }

  .tools {
    grid-area: tools;
  }

  .layers {
    display: none;
  }

  .layers.open {
    display: block;
    position: absolute;
    left: 0;
    right: 0;
    bottom: calc(61px + env(safe-area-inset-bottom));
    height: min(55%, 420px);
    border-top-left-radius: 14px;
    border-top-right-radius: 14px;
    overflow: hidden;
    box-shadow: 0 -6px 24px rgb(0 0 0 / 0.4);
    z-index: 5;
  }

  /* Laptop, tablet and phone landscape: tool rail left, canvas, layers right. */
  @media (min-width: 768px), (orientation: landscape) and (min-width: 560px) {
    .app.editing {
      grid-template-columns: auto minmax(0, 1fr) clamp(240px, 26vw, 320px);
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas:
        'header header header'
        'tools main layers';
    }

    .layers,
    .layers.open {
      grid-area: layers;
      display: block;
      position: static;
      height: auto;
      min-height: 0;
      border-radius: 0;
      box-shadow: none;
      border-left: 1px solid rgb(255 255 255 / 0.06);
      padding-right: env(safe-area-inset-right);
      background: var(--panel);
    }

    .layers :global(.close) {
      display: none;
    }
  }

  .empty {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    padding: 1.5rem;
    text-align: center;
  }

  .empty h1 {
    margin: 0.75rem 0 0;
    font-size: 1.5rem;
    font-weight: 600;
  }

  .empty p {
    margin: 0;
  }

  .empty .primary {
    margin-top: 1.25rem;
  }

  .hint {
    margin-top: 0.75rem !important;
    color: var(--muted);
    font-size: 0.875rem;
  }

  button {
    font: inherit;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .primary {
    padding: 0.7rem 1.4rem;
    background: var(--paper);
    color: var(--frame);
    font-weight: 600;
  }

  .secondary {
    padding: 0.45rem 0.9rem;
    background: rgb(255 255 255 / 0.08);
    color: var(--text);
  }

  .secondary:hover {
    background: rgb(255 255 255 / 0.14);
  }

  .drop-overlay {
    position: absolute;
    inset: 12px;
    display: grid;
    place-items: center;
    border: 2px dashed var(--paper);
    border-radius: 12px;
    background: rgb(30 31 34 / 0.85);
    font-size: 1.25rem;
    pointer-events: none;
    z-index: 10;
  }

  .toast {
    position: absolute;
    left: 50%;
    bottom: 64px;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 0.75rem;
    max-width: calc(100% - 24px);
    padding: 0.6rem 0.6rem 0.6rem 1rem;
    background: #3a3c42;
    border-radius: 10px;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.35);
    z-index: 10;
  }

  .toast.error {
    background: #5a2a2a;
  }

  .toast button {
    background: transparent;
    color: var(--text);
    font-size: 1.2rem;
    padding: 0 0.4rem;
  }
</style>

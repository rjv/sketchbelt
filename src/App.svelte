<script lang="ts">
  import { onMount } from 'svelte'
  import PhotoCanvas from './components/PhotoCanvas.svelte'
  import { firstImageFile, loadPhoto, PhotoLoadError } from './lib/photo/loadPhoto'

  let photo: HTMLCanvasElement | null = $state(null)
  let error: string | null = $state(null)
  let loading = $state(false)
  let dragDepth = $state(0)
  let fileInput: HTMLInputElement

  async function open(file: File) {
    error = null
    loading = true
    try {
      photo = await loadPhoto(file)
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

  onMount(() => {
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
      const file = firstImageFile(e.clipboardData)
      if (file) {
        e.preventDefault()
        open(file)
      }
    }
    // Stop iOS Safari from zooming the whole page on pinch outside the canvas.
    const blockPageZoom = (e: Event) => e.preventDefault()

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    document.addEventListener('gesturestart', blockPageZoom)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
      document.removeEventListener('gesturestart', blockPageZoom)
    }
  })
</script>

<input
  bind:this={fileInput}
  type="file"
  accept="image/*"
  hidden
  onchange={onFileChosen}
/>

<div class="app">
  <header>
    <div class="brand">
      <img src="./favicon.svg" alt="" width="22" height="22" />
      <span>Sketchbelt</span>
    </div>
    {#if photo}
      <button type="button" class="secondary" onclick={choose} disabled={loading}>New photo</button>
    {/if}
  </header>

  <main>
    {#if photo}
      <PhotoCanvas {photo} />
    {:else}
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

    {#if error}
      <div class="toast" role="alert">
        <span>{error}</span>
        <button type="button" onclick={() => (error = null)} aria-label="Dismiss">×</button>
      </div>
    {/if}
  </main>
</div>

<style>
  .app {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  header {
    flex: none;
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
    position: relative;
    flex: 1;
    min-height: 0;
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
  }

  .toast {
    position: absolute;
    left: 50%;
    bottom: calc(16px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 0.75rem;
    max-width: calc(100% - 24px);
    padding: 0.6rem 0.6rem 0.6rem 1rem;
    background: #5a2a2a;
    border-radius: 10px;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.35);
  }

  .toast button {
    background: transparent;
    color: var(--text);
    font-size: 1.2rem;
    padding: 0 0.4rem;
  }
</style>

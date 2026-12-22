<script lang="ts">
  import { editor } from '../lib/editor.svelte'
  import type { Tool } from '../lib/session/format'

  let { layersOpen = $bindable(false) }: { layersOpen?: boolean } = $props()

  const tools: { id: Tool; label: string; key: string; icon: string }[] = [
    {
      id: 'select',
      label: 'Select',
      key: 'V',
      icon: 'M6 3 L19 12 L12.5 13.5 L9 19.5 Z',
    },
    {
      id: 'polygon',
      label: 'Polygon',
      key: 'P',
      icon: 'M5 19 L9 5 L19 9 L16 18 Z',
    },
    {
      id: 'freehand',
      label: 'Freehand',
      key: 'F',
      icon: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z',
    },
    {
      id: 'hand',
      label: 'Move view',
      key: 'H',
      icon: 'M8 12V6.5a1.5 1.5 0 0 1 3 0V11 M11 11V5a1.5 1.5 0 0 1 3 0v6 M14 11V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-3-4a1.5 1.5 0 0 1 2.3-1.9L8 14',
    },
  ]
</script>

<nav class="toolbar" aria-label="Tools">
  <div class="group">
    {#each tools as tool (tool.id)}
      <button
        type="button"
        class:active={editor.tool === tool.id}
        aria-pressed={editor.tool === tool.id}
        title="{tool.label} ({tool.key})"
        onclick={() => editor.setTool(tool.id)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={tool.icon} /></svg>
        <span class="label">{tool.label}</span>
      </button>
    {/each}
  </div>

  <div class="group">
    <button type="button" title="Undo (⌘Z)" disabled={!editor.canUndo} onclick={() => editor.undo()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
      <span class="label">Undo</span>
    </button>
    <button type="button" title="Redo (⇧⌘Z)" disabled={!editor.canRedo} onclick={() => editor.redo()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3" /></svg>
      <span class="label">Redo</span>
    </button>
  </div>

  <div class="group layers-toggle">
    <button
      type="button"
      class:active={layersOpen}
      aria-pressed={layersOpen}
      onclick={() => (layersOpen = !layersOpen)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z M3 13l9 5 9-5" /></svg>
      <span class="label">Layers</span>
      {#if editor.doc.layers.length > 0}
        <span class="badge">{editor.doc.layers.length}</span>
      {/if}
    </button>
  </div>
</nav>

<style>
  .toolbar {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 6px calc(8px + env(safe-area-inset-right)) calc(6px + env(safe-area-inset-bottom))
      calc(8px + env(safe-area-inset-left));
    background: var(--panel);
    border-top: 1px solid rgb(255 255 255 / 0.06);
  }

  .group {
    display: flex;
    gap: 2px;
  }

  button {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: clamp(42px, 11vw, 56px);
    height: 48px;
    padding: 0 2px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: rgb(255 255 255 / 0.06);
    color: var(--text);
  }

  button.active {
    background: rgb(94 200 255 / 0.16);
    color: var(--accent);
  }

  button:disabled {
    opacity: 0.35;
    cursor: default;
  }

  svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .label {
    font-size: 0.68rem;
    white-space: nowrap;
  }

  .badge {
    position: absolute;
    top: 3px;
    right: 8px;
    min-width: 16px;
    padding: 0 4px;
    border-radius: 8px;
    background: var(--text);
    color: var(--frame);
    font-size: 0.65rem;
    font-weight: 600;
    line-height: 16px;
  }

  /* Wide screens: a vertical tool rail on the left; layers are always shown. */
  @media (min-width: 768px), (orientation: landscape) and (min-width: 560px) {
    .toolbar {
      flex-direction: column;
      justify-content: flex-start;
      gap: 1rem;
      padding: 8px 6px calc(8px + env(safe-area-inset-bottom)) calc(6px + env(safe-area-inset-left));
      border-top: 0;
      border-right: 1px solid rgb(255 255 255 / 0.06);
    }

    .group {
      flex-direction: column;
    }

    .layers-toggle {
      display: none;
    }
  }
</style>

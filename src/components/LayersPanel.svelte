<script lang="ts">
  import { editor } from '../lib/editor.svelte'

  let { onclose, onpick }: { onclose?: () => void; onpick?: () => void } = $props()

  /** Top layer first, the way layers are usually listed. */
  const layers = $derived([...editor.doc.layers].reverse())
  const count = $derived(editor.doc.layers.length)

  function addLayer() {
    editor.addLayer()
    if (editor.pickingLayerId) onpick?.()
  }

  function pickFromPhoto(id: string) {
    editor.startPicking(id)
    onpick?.()
  }

  function rename(id: string, e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const name = input.value.trim()
    if (name) editor.updateLayer(id, { name })
    else input.value = editor.doc.layers.find((l) => l.id === id)?.name ?? ''
  }

  function index(id: string) {
    return editor.doc.layers.findIndex((l) => l.id === id)
  }
</script>

<section class="panel" aria-label="Layers">
  <header>
    <h2>Layers <span class="count">{count}</span></h2>
    <label class="toggle" title="Outline every shape">
      <input type="checkbox" bind:checked={editor.outlines} />
      Outlines
    </label>
    <button type="button" class="add" onclick={addLayer}>+ Add</button>
    {#if onclose}
      <button type="button" class="close" onclick={onclose} aria-label="Close layers">×</button>
    {/if}
  </header>

  {#if count === 0}
    <p class="empty">Add a layer for each main color in the photo, then draw its shapes.</p>
  {:else}
    <ul>
      {#each layers as layer (layer.id)}
        {@const active = layer.id === editor.activeLayerId}
        <li class:active>
          <div class="row">
            <button
              type="button"
              class="icon"
              aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
              title={layer.visible ? 'Hide' : 'Show'}
              onclick={() => editor.updateLayer(layer.id, { visible: !layer.visible })}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {#if layer.visible}
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                {:else}
                  <path d="M3 3l18 18 M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.8 M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
                {/if}
              </svg>
            </button>
            <button type="button" class="select" class:grow={!active} onclick={() => editor.selectLayer(layer.id)}>
              <span class="swatch" style:background={layer.color} class:faded={!layer.visible}></span>
              {#if !active}
                <span class="name">{layer.name}</span>
              {/if}
            </button>
            {#if active}
              <input
                class="name-input"
                value={layer.name}
                aria-label="Layer name"
                onchange={(e) => rename(layer.id, e)}
                onkeydown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
              />
            {/if}
            <span class="shapes" title="Shapes on this layer">{layer.shapes.length}</span>
          </div>

          {#if active}
            <div class="details">
              <div class="line">
                <button type="button" class="small" onclick={() => pickFromPhoto(layer.id)}>
                  Pick from photo
                </button>
                <label class="small color">
                  Adjust
                  <input
                    type="color"
                    value={layer.color}
                    oninput={(e) =>
                      editor.updateLayer(layer.id, { color: (e.currentTarget as HTMLInputElement).value }, `color:${layer.id}`)}
                    onchange={() => editor.endChange()}
                  />
                </label>
              </div>
              <label class="line opacity">
                <span>Opacity</span>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={layer.opacity}
                  oninput={(e) =>
                    editor.updateLayer(
                      layer.id,
                      { opacity: Number((e.currentTarget as HTMLInputElement).value) },
                      `opacity:${layer.id}`,
                    )}
                  onchange={() => editor.endChange()}
                />
                <span class="value">{Math.round(layer.opacity * 100)}%</span>
              </label>
              <div class="line">
                <button
                  type="button"
                  class="small"
                  disabled={index(layer.id) === count - 1}
                  onclick={() => editor.moveLayer(layer.id, 1)}>Move up</button
                >
                <button
                  type="button"
                  class="small"
                  disabled={index(layer.id) === 0}
                  onclick={() => editor.moveLayer(layer.id, -1)}>Move down</button
                >
                <button type="button" class="small danger" onclick={() => editor.deleteLayer(layer.id)}>
                  Delete
                </button>
              </div>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--panel);
  }

  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 0.75rem;
    border-bottom: 1px solid rgb(255 255 255 / 0.06);
  }

  h2 {
    flex: 1;
    margin: 0;
    font-size: 0.95rem;
    font-weight: 600;
  }

  .count {
    color: var(--muted);
    font-weight: 400;
    margin-left: 0.25rem;
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.8rem;
    color: var(--muted);
    cursor: pointer;
  }

  button {
    font: inherit;
    color: var(--text);
    border: 0;
    border-radius: 8px;
    background: transparent;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .add {
    padding: 0.4rem 0.75rem;
    background: var(--paper);
    color: var(--frame);
    font-weight: 600;
    font-size: 0.85rem;
  }

  .close {
    font-size: 1.4rem;
    line-height: 1;
    padding: 0.1rem 0.4rem;
    color: var(--muted);
  }

  .empty {
    margin: 0;
    padding: 1.25rem 1rem;
    color: var(--muted);
    font-size: 0.9rem;
  }

  ul {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 0.25rem 0;
    list-style: none;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  li {
    margin: 0 0.4rem;
    border-radius: 8px;
  }

  li.active {
    background: rgb(94 200 255 / 0.1);
    box-shadow: inset 0 0 0 1px rgb(94 200 255 / 0.4);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 44px;
    padding-right: 0.6rem;
  }

  .icon {
    flex: none;
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }

  .icon svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.75;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .select {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 40px;
    padding: 0 0.25rem;
    text-align: left;
  }

  .select.grow {
    flex: 1;
    min-width: 0;
  }

  .swatch {
    flex: none;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25);
  }

  .swatch.faded {
    opacity: 0.35;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name-input {
    flex: 1;
    min-width: 0;
    padding: 0.35rem 0.5rem;
    border: 1px solid rgb(255 255 255 / 0.15);
    border-radius: 6px;
    background: rgb(0 0 0 / 0.2);
    color: var(--text);
    font: inherit;
  }

  .shapes {
    flex: none;
    min-width: 1.5rem;
    color: var(--muted);
    font-size: 0.8rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .details {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.25rem 0.6rem 0.7rem 2.75rem;
  }

  .line {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .small {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 34px;
    padding: 0 0.7rem;
    border-radius: 7px;
    background: rgb(255 255 255 / 0.08);
    font-size: 0.82rem;
    cursor: pointer;
  }

  .small:hover:not(:disabled) {
    background: rgb(255 255 255 / 0.14);
  }

  .color input {
    width: 26px;
    height: 22px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }

  .danger {
    color: #ff9b9b;
  }

  .opacity {
    font-size: 0.82rem;
    color: var(--muted);
  }

  .opacity input {
    flex: 1;
    min-width: 80px;
  }

  .value {
    min-width: 2.5rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>

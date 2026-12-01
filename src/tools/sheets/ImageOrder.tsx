import { Trash2, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { SortableGrid } from '../../components/SortableGrid'
import type { ImageList } from './useDecodedItems'

export function ImageOrder({
  list,
  onFiles,
  title,
}: {
  list: ImageList
  onFiles: (files: File[]) => void
  title: string
}) {
  return (
    <>
      <div className="toolbar">
        <h2 className="sht-sub">
          {title} ({list.items.length})
        </h2>
        <button type="button" className="btn btn-sm btn-danger" onClick={list.clear}>
          <Trash2 size={15} aria-hidden="true" />
          Clear
        </button>
      </div>
      <SortableGrid
        ariaLabel={`${title} order`}
        items={list.items}
        getKey={(item) => item.id}
        getLabel={(item) => item.name}
        onMove={list.move}
        renderMedia={(item) => (item.thumbUrl ? <img src={item.thumbUrl} alt="" draggable={false} /> : null)}
        renderActions={(item) => (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove ${item.name}`}
            onClick={() => list.remove(item.id)}
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      />
      <div className="sht-more">
        <DropZone compact multiple accept="image/*" label="Add more images" buttonLabel="Add" onFiles={onFiles} />
      </div>
    </>
  )
}

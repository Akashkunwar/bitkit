import { Trash2, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { SortableGrid } from '../../components/SortableGrid'
import { useI18n } from '../../lib/i18n'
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
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <>
      <div className="toolbar">
        <h2 className="sht-sub">
          {title} ({list.items.length})
        </h2>
        <button type="button" className="btn btn-sm btn-danger" onClick={() => list.clear()}>
          <Trash2 size={15} aria-hidden="true" />
          {L('Clear', 'साफ़ करें')}
        </button>
      </div>
      <SortableGrid
        ariaLabel={L(`${title} order`, `${title}: क्रम`)}
        items={list.items}
        getKey={(item) => item.id}
        getLabel={(item) => item.name}
        onMove={list.move}
        renderMedia={(item) => (item.thumbUrl ? <img src={item.thumbUrl} alt="" draggable={false} /> : null)}
        renderActions={(item) => (
          <button
            type="button"
            className="icon-btn"
            aria-label={L(`Remove ${item.name}`, `${item.name} हटाएँ`)}
            onClick={() => list.remove(item.id)}
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      />
      <div className="sht-more">
        <DropZone
          compact
          multiple
          accept="image/*"
          label={L('Add more images', 'और तस्वीरें जोड़ें')}
          buttonLabel={L('Add', 'जोड़ें')}
          onFiles={onFiles}
        />
      </div>
    </>
  )
}

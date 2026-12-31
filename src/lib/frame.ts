/** Ready colours to put behind a picture. */
export const BACKDROPS: { id: string; label: string; css: string; stops: string[] }[] = [
  {
    id: 'indigo',
    label: 'Indigo',
    css: 'linear-gradient(135deg,#6366f1,#8b5cf6,#d946ef)',
    stops: ['#6366f1', '#8b5cf6', '#d946ef'],
  },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(135deg,#f97316,#ec4899)', stops: ['#f97316', '#ec4899'] },
  { id: 'ocean', label: 'Ocean', css: 'linear-gradient(135deg,#06b6d4,#3b82f6)', stops: ['#06b6d4', '#3b82f6'] },
  { id: 'mint', label: 'Mint', css: 'linear-gradient(135deg,#34d399,#0ea5e9)', stops: ['#34d399', '#0ea5e9'] },
  { id: 'peach', label: 'Peach', css: 'linear-gradient(135deg,#fde68a,#fca5a5)', stops: ['#fde68a', '#fca5a5'] },
  { id: 'night', label: 'Night', css: 'linear-gradient(135deg,#0f172a,#334155)', stops: ['#0f172a', '#334155'] },
  { id: 'paper', label: 'Paper', css: '#f3f4f6', stops: ['#f3f4f6'] },
  { id: 'white', label: 'White', css: '#ffffff', stops: ['#ffffff'] },
]

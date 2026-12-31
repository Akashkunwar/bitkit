import { BriefcaseBusiness, Code2, Landmark, Presentation, Store, Video } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Copy } from '../lib/outsideConnections'

/**
 * Short lists of tools for one kind of job, for somebody who does not know
 * where to begin. Only the six names load with Home; the tools in each are in
 * starterTools.ts. Home opens one by its address, such as /?set=teacher.
 */
export type StarterSetId = 'job' | 'exam' | 'shop' | 'teacher' | 'creator' | 'developer'

export const STARTER_SETS: { id: StarterSetId; title: Copy; icon: LucideIcon }[] = [
  { id: 'job', title: { en: 'Job application', hi: 'नौकरी का आवेदन' }, icon: BriefcaseBusiness },
  { id: 'exam', title: { en: 'Exam and government forms', hi: 'परीक्षा और सरकारी फ़ॉर्म' }, icon: Landmark },
  { id: 'shop', title: { en: 'Small shop', hi: 'छोटी दुकान' }, icon: Store },
  { id: 'teacher', title: { en: 'Teacher', hi: 'शिक्षक' }, icon: Presentation },
  { id: 'creator', title: { en: 'Creator', hi: 'क्रिएटर' }, icon: Video },
  { id: 'developer', title: { en: 'Developer', hi: 'डेवलपर' }, icon: Code2 },
]

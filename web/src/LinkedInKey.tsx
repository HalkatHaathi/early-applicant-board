import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Helper } from '@/lib/helper'

/** Saves the Mindcase key on this Mac, so LinkedIn descriptions load without pasting. */
export function LinkedInKey({ helper, onSaved }: { helper: Helper; onSaved?: () => Promise<unknown> }) {
  const [key, setKey] = useState(''), saved = !!helper.state?.mindcase
  return <form className="flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); try { await helper.post('settings', { mindcase: key }); setKey(''); toast.success(key ? 'Key saved on this Mac' : 'Key removed'); if (key) await onSaved?.() } catch (x) { toast.error((x as Error).message) } }}>
    <Input type="password" autoComplete="off" aria-label="Mindcase key" placeholder={saved ? 'Saved. Leave empty to remove' : 'Mindcase key'} value={key} onChange={e => setKey(e.target.value)} className="max-w-xs bg-background" /><Button variant="outline" disabled={!key && !saved}>{saved && !key ? 'Remove key' : 'Save key'}</Button></form>
}

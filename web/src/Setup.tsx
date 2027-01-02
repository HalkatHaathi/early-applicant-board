import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Marks } from '@/lib/board'
import { LOCAL, MAC_URL } from '@/lib/helper'

/** Shown wherever resume features are used without the helper. */
export function Setup({ marks }: { marks: Marks }) {
  return LOCAL ? <p>The helper stopped answering. Double-click <code className="rounded bg-muted px-1.5 py-0.5 text-sm">start.command</code> again, and this page reconnects by itself.</p> : <div className="grid gap-4">
    <p>Resumes are read and tailored on your own Mac, by the Claude Code app you’re already signed in to. They never reach this public page.</p>
    <ol className="list-decimal space-y-1.5 pl-5"><li>Start the helper by double-clicking <code className="rounded bg-muted px-1.5 py-0.5 text-sm">start.command</code>.</li><li>Open the board on your Mac. Your applied and skipped jobs come along.</li></ol>
    <div className="flex flex-wrap gap-2"><Button asChild><a href={MAC_URL + '#marks=' + encodeURIComponent(JSON.stringify(marks))}>Open on my Mac</a></Button>
      <Button variant="outline" asChild><a href="https://github.com/HalkatHaathi/early-applicant-board/tree/main/helper" target="_blank" rel="noopener">Get the helper<ExternalLink /></a></Button></div>
  </div>
}
export function SetupDialog({ open, onOpenChange, marks }: { open: boolean; onOpenChange: (o: boolean) => void; marks: Marks }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent><DialogHeader><DialogTitle>Tailor your resume on your Mac</DialogTitle><DialogDescription className="sr-only">How to start the resume helper</DialogDescription></DialogHeader><Setup marks={marks} /></DialogContent></Dialog>
}

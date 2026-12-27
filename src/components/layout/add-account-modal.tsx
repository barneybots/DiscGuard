import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { AdicionarConta } from "./adicionar-conta"

export function AddAccountModal({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => unknown }) {
  return (
    <Dialog open={open} onOpenChange={(aberto) => { if (!aberto) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adicionar conta</DialogTitle>
          <DialogDescription>Escolha como conectar</DialogDescription>
        </DialogHeader>
        <AdicionarConta onPronto={async () => { await onAdded(); onClose() }} />
      </DialogContent>
    </Dialog>
  )
}

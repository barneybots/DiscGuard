import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api-client"
import { aplicarCorPainel, aplicarAparencia, aplicarTema, resetarTema } from "@/hooks/use-cor-painel"
import { getTema } from "@/lib/themes"
import { ThemePickerModal } from "@/components/theme-picker-modal"
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogFooter, AlertDialogTitle, AlertDialogDescription, AlertDialogAction, AlertDialogCancel } from "@/components/ui/alert-dialog"
import { FolderOpen, Loader2, Monitor, Palette, Settings, Timer, Trash2 } from "lucide-react"
import { Painel, Campo, Opcoes, Opcao, Escolhas, Vazio } from "@/components/hud/kit"
import type { AppSettings } from "@/types/api"

const DELAY_OPTIONS = [
  { value: 300, label: "300ms", desc: "Rápido" },
  { value: 500, label: "500ms", desc: "Normal" },
  { value: 700, label: "700ms", desc: "Seguro" },
  { value: 1000, label: "1s", desc: "Lento" },
  { value: 1500, label: "1.5s", desc: "Muito lento" },
]

export default function PaginaConfiguracoes() {
  const [settings, setSettings] = useState<Partial<AppSettings>>({
    corPainel: "#ffffff",
    tema: "padrao",
    delay: 700,
    aguardarFetch: true,
    aparencia: {
      bloomIntensidade: "sutil",
      estiloCards: "glass",
      tamanhoFonte: "normal",
      mostrarGrade: false,
    },
    general: {
      language: "pt-BR",
      notifications: true,
      minimizeToTray: true,
      logLevel: "info",
    },
    storage: {
      backupsDir: "",
      logsDir: "",
    },
  })
  const [salvando, setSalvando] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [customDelay, setCustomDelay] = useState(false)
  const savedSettings = useRef<string>("")

  const hasChanges = savedSettings.current !== "" && JSON.stringify(settings) !== savedSettings.current

  useEffect(() => {
    api.getSettings()
      .then((res) => {
        const data = res.data as Partial<AppSettings>
        setSettings(data)
        savedSettings.current = JSON.stringify(data)
        if (data.delay && !DELAY_OPTIONS.some((o) => o.value === data.delay)) {
          setCustomDelay(true)
        }
      })
      .catch(() => {})
      .finally(() => setCarregando(false))
  }, [])

  const handleSave = async () => {
    setSalvando(true)
    try {
      await api.updateSettings(settings)
      const temaId = settings.tema || 'custom'
      if (temaId === 'custom' || temaId === 'padrao') {
        resetarTema()
        if (temaId === 'custom' && settings.corPainel) aplicarCorPainel(settings.corPainel)
      } else {
        const tema = getTema(temaId)
        if (tema) aplicarTema(tema)
      }
      if (settings.aparencia) aplicarAparencia(settings.aparencia)
      savedSettings.current = JSON.stringify(settings)
    } catch {} finally {
      setSalvando(false)
    }
  }

  const updateGeneral = (key: string, value: unknown) => {
    setSettings((s) => ({
      ...s,
      general: { ...s.general!, [key]: value } as AppSettings["general"],
    }))
  }

  const updateAparencia = (key: string, value: unknown) => {
    setSettings((s) => {
      const novaAparencia = { ...s.aparencia!, [key]: value } as AppSettings["aparencia"]
      aplicarAparencia(novaAparencia)
      return { ...s, aparencia: novaAparencia }
    })
  }

  const pickDirectory = async (key: "backupsDir" | "logsDir") => {
    const dir = await window.electronAPI?.dialog.openDirectory()
    if (dir) {
      setSettings((s) => ({
        ...s,
        storage: { ...s.storage!, [key]: dir } as AppSettings["storage"],
      }))
    }
  }

  if (carregando) return <Vazio icone={Settings} titulo="Carregando" />

  const aparencia = settings.aparencia
  const desfazer = () => {
    const prev = JSON.parse(savedSettings.current) as Partial<AppSettings>
    setSettings(prev)
    const temaId = prev.tema || 'custom'
    if (temaId === 'custom' || temaId === 'padrao') {
      resetarTema()
      if (temaId === 'custom' && prev.corPainel) aplicarCorPainel(prev.corPainel)
    } else {
      const t = getTema(temaId)
      if (t) aplicarTema(t)
    }
    if (prev.aparencia) aplicarAparencia(prev.aparencia)
  }
  const apagarTudo = async () => {
    try {
      await api.clearAllData()
      window.electronAPI?.notification.show({ title: "DiscGuard", body: "Todos os dados foram apagados. Reinicie o app." })
      window.electronAPI?.app.quit()
    } catch {
    }
  }
  const pasta = (chave: "backupsDir" | "logsDir", rotulo: string) => (
    <Campo rotulo={rotulo}>
      <div className="hud-campo-linha">
        <Input value={settings.storage?.[chave] ?? ""} readOnly placeholder="Pasta padrão" aria-label={rotulo} className="h-11 border-border bg-secondary/40 text-sm" />
        <Button variant="outline" className="h-11" onClick={() => pickDirectory(chave)}><FolderOpen size={16} />Escolher</Button>
      </div>
    </Campo>
  )

  return (
    <div className="hud-tela">
      <Painel icone={Palette} titulo="Aparência">
        <div className="grid gap-5">
          <ThemePickerModal
            tema={settings.tema ?? "custom"}
            corPainel={settings.corPainel ?? "#ffffff"}
            onSelectTema={(temaId) => {
              setSettings((s) => ({ ...s, tema: temaId }))
              if (temaId === 'custom' || temaId === 'padrao') {
                resetarTema()
                if (temaId === 'custom' && settings.corPainel) aplicarCorPainel(settings.corPainel)
              } else {
                const t = getTema(temaId)
                if (t) aplicarTema(t)
              }
            }}
            onSelectCor={(cor) => {
              setSettings((s) => ({ ...s, corPainel: cor }))
              resetarTema()
              aplicarCorPainel(cor)
            }}
          />
          <Campo rotulo="Luzes do fundo">
            <Escolhas rotulo="Luzes do fundo" valor={aparencia?.bloomIntensidade ?? "sutil"} onChange={(v) => updateAparencia("bloomIntensidade", v)} opcoes={[
              { id: "desligado", titulo: "Desligadas" }, { id: "sutil", titulo: "Sutis" }, { id: "normal", titulo: "Normais" }, { id: "intenso", titulo: "Fortes" },
            ]} />
          </Campo>
          <div className="hud-par">
            <Campo rotulo="Painéis">
              <Escolhas rotulo="Painéis" valor={aparencia?.estiloCards ?? "glass"} onChange={(v) => updateAparencia("estiloCards", v)} opcoes={[
                { id: "glass", titulo: "Vidro" }, { id: "flat", titulo: "Sólido" }, { id: "bordered", titulo: "Contorno" },
              ]} />
            </Campo>
            <Campo rotulo="Tamanho do texto">
              <Escolhas rotulo="Tamanho do texto" valor={aparencia?.tamanhoFonte ?? "normal"} onChange={(v) => updateAparencia("tamanhoFonte", v)} opcoes={[
                { id: "pequeno", titulo: "Pequeno" }, { id: "normal", titulo: "Normal" }, { id: "grande", titulo: "Grande" },
              ]} />
            </Campo>
          </div>
          <Opcoes>
            <Opcao titulo="Grade de fundo" descricao="Linhas finas atrás dos painéis" ativo={aparencia?.mostrarGrade ?? true} onChange={(v) => updateAparencia("mostrarGrade", v)} />
          </Opcoes>
        </div>
      </Painel>

      <Painel icone={Timer} titulo="Ritmo das ferramentas" descricao="Intervalos maiores têm menos chance de o Discord limitar a conta">
        <div className="grid gap-5">
          <Escolhas rotulo="Intervalo entre ações" valor={customDelay ? "outro" : String(settings.delay)} onChange={(v) => {
            setCustomDelay(v === "outro")
            if (v !== "outro") setSettings((s) => ({ ...s, delay: Number(v) }))
          }} opcoes={[...DELAY_OPTIONS.map((o) => ({ id: String(o.value), titulo: o.label, desc: o.desc })), { id: "outro", titulo: "Outro", desc: "Você escolhe" }]} />
          {customDelay && (
            <Campo rotulo="Intervalo em milissegundos">
              <Input type="number" min={100} step={50} autoFocus aria-label="Intervalo em milissegundos" value={settings.delay ?? ""} className="h-11 max-w-36 border-border bg-secondary/40 text-sm"
                onChange={(e) => {
                  const n = parseInt(e.target.value)
                  if (e.target.value === "") setSettings((s) => ({ ...s, delay: undefined }))
                  else if (!isNaN(n)) setSettings((s) => ({ ...s, delay: n }))
                }} />
            </Campo>
          )}
          <Opcoes>
            <Opcao titulo="Esperar a resposta do Discord" descricao="Só segue para a próxima ação depois que a anterior for confirmada" ativo={settings.aguardarFetch ?? true} onChange={(v) => setSettings((s) => ({ ...s, aguardarFetch: v }))} />
          </Opcoes>
        </div>
      </Painel>

      <Painel icone={Monitor} titulo="Aplicativo">
        <div className="grid gap-5">
          <Opcoes>
            <Opcao titulo="Notificações do Windows" descricao="Avisa quando uma limpeza começa e termina" ativo={settings.general?.notifications ?? true} onChange={(v) => updateGeneral("notifications", v)} />
            <Opcao titulo="Continuar na bandeja" descricao="Fechar a janela não encerra o app" ativo={settings.general?.minimizeToTray ?? true} onChange={(v) => updateGeneral("minimizeToTray", v)} />
          </Opcoes>
          <Campo rotulo="Detalhe dos logs">
            <Escolhas rotulo="Detalhe dos logs" valor={settings.general?.logLevel ?? "info"} onChange={(v) => updateGeneral("logLevel", v)} opcoes={[
              { id: "error", titulo: "Só erros" }, { id: "warn", titulo: "Avisos" }, { id: "info", titulo: "Normal" }, { id: "debug", titulo: "Tudo" },
            ]} />
          </Campo>
          <div className="hud-par">
            {pasta("backupsDir", "Pasta dos backups")}
            {pasta("logsDir", "Pasta dos logs")}
          </div>
        </div>
      </Painel>

      <Painel icone={Trash2} titulo="Apagar todos os dados" descricao="Remove contas, backups, logs, analytics e avatares deste computador. As configurações ficam."
        acoes={
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="destructive"><Trash2 size={16} />Apagar tudo</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Apagar todos os dados?</AlertDialogTitle>
                <AlertDialogDescription>Contas, backups, logs, analytics e avatares serão removidos deste computador e o app vai fechar. Não dá para desfazer.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={apagarTudo} className="bg-destructive text-white hover:bg-destructive/90">Apagar tudo</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        } />

      <div className="hud-salvar" data-visivel={hasChanges} inert={!hasChanges}>
        <span>Alterações não salvas</span>
        <Button variant="ghost" onClick={desfazer}>Desfazer</Button>
        <Button onClick={handleSave} disabled={salvando}>{salvando && <Loader2 size={15} className="animate-spin" />}Salvar</Button>
      </div>
    </div>
  )
}

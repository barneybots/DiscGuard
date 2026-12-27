import type { ReactNode } from "react"
import { LayoutDashboard, Trash2, UserMinus, LogOut as LogOutIcon, PhoneOff, MoveRight, Timer, MicOff, VolumeX, Users, Anchor, Shield, Copy, Image, Gamepad2, Settings, Terminal, BarChart3, Archive, Package, User, MessageSquare, UserCog, Server, PhoneCall, Database, Wrench, ListTodo, Eye, Radio, Crosshair, BellRing, PieChart } from "lucide-react"

export interface ItemMenu {
  titulo: string
  icone: ReactNode
  href: string
}

export interface SecaoMenu {
  titulo: string
  icone: ReactNode
  itens: ItemMenu[]
  defaultOpen?: boolean
  alwaysOpen?: boolean
}

export const secoesMenu: SecaoMenu[] = [
  {
    titulo: "Geral",
    icone: <LayoutDashboard size={16} />,
    defaultOpen: true,
    alwaysOpen: true,
    itens: [
      { titulo: "Visão Geral", icone: <LayoutDashboard size={16} />, href: "/" },
      { titulo: "Perfil", icone: <User size={16} />, href: "/perfil" },
      { titulo: "Analytics", icone: <BarChart3 size={16} />, href: "/analytics" },
    ],
  },
  {
    titulo: "Mensagens",
    icone: <MessageSquare size={16} />,
    itens: [
      { titulo: "Limpar DM", icone: <Trash2 size={16} />, href: "/limpar-dm" },
      { titulo: "Limpar DM dos Amigos", icone: <Trash2 size={16} />, href: "/limpar-dm-amigos" },
      { titulo: "Limpar DMs Abertas", icone: <Trash2 size={16} />, href: "/limpar-dms" },
      { titulo: "Limpar Package", icone: <Package size={16} />, href: "/limpar-package" },
      { titulo: "Abrir DMs", icone: <MessageSquare size={16} />, href: "/abrir-dms" },
      { titulo: "Fechar DMs", icone: <PhoneOff size={16} />, href: "/fechar-dms" },
    ],
  },
  {
    titulo: "Conta",
    icone: <UserCog size={16} />,
    itens: [
      { titulo: "Remover Amigos", icone: <UserMinus size={16} />, href: "/remover-amigos" },
      { titulo: "Sair de Servidores", icone: <LogOutIcon size={16} />, href: "/sair-servidores" },
    ],
  },
  {
    titulo: "Servidores",
    icone: <Server size={16} />,
    itens: [
      { titulo: "Clonar Servidor", icone: <Copy size={16} />, href: "/clonar-servidor" },
      { titulo: "Scraper Ícones", icone: <Image size={16} />, href: "/scraper-icones" },
    ],
  },
  {
    titulo: "Call",
    icone: <PhoneCall size={16} />,
    itens: [
      { titulo: "Desconectar Call", icone: <PhoneOff size={16} />, href: "/desconectar-call" },
      { titulo: "Mover Call", icone: <MoveRight size={16} />, href: "/mover-call" },
      { titulo: "Farm Call", icone: <Timer size={16} />, href: "/farm-call" },
      { titulo: "Mutar Call", icone: <MicOff size={16} />, href: "/mutar-call" },
      { titulo: "Ensurdecer Call", icone: <VolumeX size={16} />, href: "/ensurdecer-call" },
      { titulo: "Listar Call", icone: <Users size={16} />, href: "/listar-call" },
      { titulo: "Elevador", icone: <MoveRight size={16} />, href: "/elevador" },
      { titulo: "Coleira", icone: <Anchor size={16} />, href: "/coleira" },
      { titulo: "Proteger User", icone: <Shield size={16} />, href: "/proteger-user" },
      { titulo: "Tormentar", icone: <Crosshair size={16} />, href: "/tormentar" },
    ],
  },
  {
    titulo: "Dados",
    icone: <Database size={16} />,
    itens: [
      { titulo: "Análise de Package", icone: <PieChart size={16} />, href: "/analise-package" },
      { titulo: "Backups", icone: <Archive size={16} />, href: "/backups" },
    ],
  },
  {
    titulo: "Monitoramento",
    icone: <Eye size={16} />,
    itens: [
      { titulo: "Dashboard", icone: <Radio size={16} />, href: "/monitoramento" },
      { titulo: "Alertas", icone: <BellRing size={16} />, href: "/alertas" },
      { titulo: "Configuração", icone: <Settings size={16} />, href: "/monitoramento/config" },
    ],
  },
  {
    titulo: "Sistema",
    icone: <Wrench size={16} />,
    alwaysOpen: true,
    itens: [
      { titulo: "Tasks", icone: <ListTodo size={16} />, href: "/tasks" },
      { titulo: "Prefix Commands", icone: <Terminal size={16} />, href: "/prefix-commands" },
      { titulo: "Rich Presence", icone: <Gamepad2 size={16} />, href: "/rpc" },
      { titulo: "Configurações", icone: <Settings size={16} />, href: "/configuracoes" },
    ],
  },
]

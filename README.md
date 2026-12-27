<div align="center">

<img src="public/icon.png" width="112" alt="Escudo do DiscGuard">

# DiscGuard

Um painel para cuidar das suas contas do Discord, direto do seu Windows.

[Baixar](https://github.com/barneybots/DiscGuard/releases) · [O que ele faz](#o-que-ele-faz) · [Rodar do código](#rodar-do-código) · [Relatar um problema](https://github.com/barneybots/DiscGuard/issues)

<img src="docs/prints/inicio.jpg" alt="Tela inicial com uma limpeza de mensagens em andamento">

<sub>Contas e números dos prints são inventados.</sub>

</div>

> [!WARNING]
> O DiscGuard automatiza contas de usuário, e isso é proibido pelos [Termos de Serviço do Discord](https://discord.com/terms). Sua conta pode ser suspensa. Use sabendo do risco, de preferência fora da conta principal.

## Como é usar

**Você escolhe a conta.** O app abre em uma tela de entrada e pergunta qual conta usar. Nenhuma conecta sozinha.

**Tudo começa no Início.** Uma tela só mostra a conta, os emblemas, o caminho até o próximo nível de Nitro e de boost, o que você fez nos últimos 14 dias e a tarefa que está rodando.

**Nada some sem perguntar.** O que não tem volta pede confirmação e mostra em qual conta vai acontecer.

**Tem a sua cara.** São 11 temas: Dark Glass, Dracula, Cyberpunk, Hello Kitty, Kuromi, Manga, Neo-Brutalism, Bob Esponja, Rabisco, Windows XP e My Little Pony.

<div align="center">
<img src="docs/prints/contas.jpg" width="720" alt="Tela de escolha de conta">
</div>

## O que ele faz

### Conversas

- **Limpar DM**: apaga as suas mensagens de uma conversa ou canal
- **Limpar DM dos Amigos** e **Limpar DMs Abertas**: fazem o mesmo em várias conversas de uma vez
- **Limpar Package**: usa o pacote de dados do Discord para achar e apagar mensagens antigas
- **Abrir DMs** e **Fechar DMs**: abrem ou fecham conversas em lote
- **Assombração**: deixa o "digitando…" aceso em uma conversa, sem enviar nada

### Vínculos e comunidades

- **Remover Amigos** e **Sair de Servidores**: limpeza em lote
- **Clonar Servidor**: copia canais, cargos, emojis e configurações
- **Scraper de Ícones**: junta as imagens de um canal e envia para outro

### Voz

- **Mover**, **Desconectar**, **Mutar** e **Ensurdecer**: agem na call inteira
- **Ímã**: junta em um canal todo mundo que está em call no servidor
- **Farm Call**: mantém a conta em uma call
- **Listar Call**: mostra quem está em cada call
- **Carrapato**: a sua conta acompanha alguém quando a pessoa troca de canal
- **Coleira**: mantém pessoas no mesmo canal que você
- **Elevador**: move alguém entre os canais de uma categoria até você parar
- **Proteger User**: desfaz na hora quando mutam ou ensurdecem alguém
- **Tormentar**: repete ações em alguém até você parar

As ações sobre outras pessoas dependem das permissões da sua conta no servidor.

### Arquivo

- **Backups**: guarda conversas com imagens, figurinhas e embeds
- **Análise de Package**: transforma o seu pacote de dados em gráficos

### Radar

- **Visão do radar**: registra calls, mensagens e menções que as suas contas conseguem ver
- **Alertas**: avisa quando aparece uma palavra que você escolheu
- **Dossiê**: exporta em uma pasta o que o radar registrou

O radar guarda informações de outras pessoas. Use só com quem sabe e concorda, e não divulgue o que ele registrar.

### Ajustes

- **Rich Presence**: mostra o DiscGuard no seu perfil, ou um app seu
- **Prefix Commands**: comandos digitados direto no chat
- **Tasks**: acompanha e cancela o que está rodando

## Instalar

1. Baixe um dos arquivos na [página de versões](https://github.com/barneybots/DiscGuard/releases):
   - `DiscGuard Setup` instala no Windows
   - `DiscGuard`, sem "Setup", abre sem instalar
2. Abra o app e adicione uma conta. Ele pode procurar as que já estão no Discord deste computador, ou você cola um token.
3. Escolha a conta e entre.

**O Windows avisou "editor desconhecido"?** O app não tem assinatura digital paga, então esse aviso é esperado. O código está todo aqui: se preferir não confiar no arquivo pronto, [monte o seu](#rodar-do-código). Baixe somente deste repositório.

## Seus dados

- O app roda no seu computador e conversa com o Discord. Não existe servidor do DiscGuard e não há coleta de uso.
- Contas, backups e registros ficam em `%APPDATA%\DiscGuard`.
- **Os tokens ficam nessa pasta sem criptografia.** Quem tiver um token entra na sua conta, então nunca compartilhe a pasta. Se um token vazar, troque a senha do Discord.

## Rodar do código

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo.

```powershell
git clone https://github.com/barneybots/DiscGuard.git
cd DiscGuard
npm.cmd install
npm.cmd run dev:electron
```

Para gerar os instaladores na pasta `release`:

```powershell
npm.cmd run build:electron
```

| Pasta | O que tem |
|:--|:--|
| `src` | A interface, em React |
| `server` | A API local e as ferramentas |
| `electron` | A janela, a bandeja e a abertura do app |
| `public` | Ícones, temas e telas de apoio |

## Participar

Achou um erro ou tem uma ideia? [Abra uma issue](https://github.com/barneybots/DiscGuard/issues) contando o que você fez e o que apareceu. Tire tokens e nomes dos prints antes de enviar.

## Licença

[MIT](LICENSE). Mantido por [@barneybots](https://github.com/barneybots). O DiscGuard não tem ligação com o Discord.

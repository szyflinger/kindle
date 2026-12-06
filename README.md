# Kindle Highlights (iOS)

Fork de [hadynz/obsidian-kindle-plugin](https://github.com/hadynz/obsidian-kindle-plugin) que **roda no Obsidian para iOS/iPadOS** (e continua funcionando no desktop). O plugin original é `isDesktopOnly` porque usa Electron (janela de login da Amazon) e módulos do Node (`fs`, `path`, `Buffer`). Aqui tudo isso foi trocado por APIs web/Obsidian. Templates, formato das notas, diff de highlights, ignorar livros e o menu "Resync" são os mesmos do original.

## Três formas de importar

| Método | Precisa de | Como |
|---|---|---|
| **Safari bookmarklet** (recomendado no iPhone) | só do Safari logado na Amazon | Configurações → *Copy bookmarklet* → crie um favorito no Safari e cole como endereço → abra `read.amazon.com/notebook` (ou `ler.amazon.com.br/notebook`), role a lista até carregar todos os livros, toque no favorito → *Copy* → no Obsidian: *Sync highlights* → *Safari bookmarklet (clipboard)* |
| **Amazon Cloud (cookie)** | header `Cookie` de uma sessão logada | Cole nas configurações (copie no desktop: DevTools → Network → `notebook` → Request headers → `cookie`). Sincroniza e permite *Resync* de um livro com um toque |
| **My Clippings.txt** | arquivo do Kindle | *Sync highlights* → *Upload "My Clippings" file* → escolha o arquivo no app Arquivos |

## Instalação (manual)

Copie `main.js`, `manifest.json` e `styles.css` para `<vault>/.obsidian/plugins/kindle-highlights-mobile/` (iCloud Drive, Obsidian Sync ou Mac) e ative o plugin. Também funciona com o BRAT se este código estiver em um repositório GitHub com release.

## Diferenças em relação ao original

- Sem login embutido: sessão por cookie colado (ou bookmarklet).
- My Clippings lido com seletor de arquivo web, sem `fs`.
- Região **Brazil** (`ler.amazon.com.br`) adicionada, com datas em português.
- Alvo de build `web` e `isDesktopOnly: false`.

## Segurança

O cookie fica em `data.json` do plugin, dentro do vault. Trate como senha: não publique/sincronize esse arquivo em lugar público. O bookmarklet não envia nada para fora do Safari — ele lê a página da Amazon já logada e só gera texto para você copiar.

## Desenvolvimento

```bash
npm install --ignore-scripts
npm test
npm run build   # gera dist/main.js (+ regenera o bookmarklet)
```

O código-fonte do bookmarklet está em `bookmarklet/kindle-export.js`.

# Kindle iOS

Fork de [hadynz/obsidian-kindle-plugin](https://github.com/hadynz/obsidian-kindle-plugin) que **roda no Obsidian para iOS/iPadOS** (e continua funcionando no desktop). O plugin original é `isDesktopOnly` porque usa Electron (janela de login da Amazon) e módulos do Node (`fs`, `path`, `Buffer`). Aqui tudo isso foi trocado por APIs web/Obsidian. Templates, formato das notas, diff de highlights, ignorar livros e o menu "Resync" são os mesmos do original.

## Formas de importar

| Método | Quais livros | Como |
|---|---|---|
| **Kindle app (HTML)** | qualquer um, inclusive EPUB enviado por você | No app Kindle: *Notebook* → *Share* → *Export notebook* → salve em Arquivos. No Obsidian: comando *Import file* (aceita vários de uma vez) |
| **My Clippings.txt** | tudo que foi marcado no aparelho | Copie `documents/My Clippings.txt` do Kindle e use *Import file* |
| **Safari bookmarklet** | comprados na Amazon | Configurações → *Copy bookmarklet* → crie um favorito no Safari com esse endereço → abra `ler.amazon.com.br/notebook`, role até carregar todos os livros, toque no favorito → *Copy* → comando *Import clipboard* |
| **Amazon Cloud (cookie)** | comprados na Amazon | Cole o header `Cookie` nas configurações e use o comando *Sync*. Permite *Resync* de um livro |

Livros importados de arquivo são procurados na Amazon pelo título e autor para obter ASIN, capa, link, páginas, editora e ISBN.

## Livro que já tem nota

Se a pasta de livros já tem uma nota do mesmo título e autor, criada de qualquer forma, os destaques entram nela, em *# Destaques*.

## Ao importar de novo

- Só entram destaques novos, logo depois dos que já existem.
- Propriedades vazias são preenchidas só com dados do livro (textos fixos do template, como `status: lendo`, valem apenas para notas novas); as que já têm valor e o que você escreveu não mudam.
- *Fill properties* preenche `pages`, `editora`, `isbn`, `asin`, `url` e `cover` vazios em todas as notas da pasta de livros, inclusive as que não foram criadas pelo plugin, sem sincronizar.
- *Remove empty pages* apaga a propriedade `pages` das notas em que ela ficou vazia, depois de mostrar a lista.

## Instalação (manual)

Copie `main.js`, `manifest.json` e `styles.css` para `<vault>/.obsidian/plugins/kindle-highlights-mobile/` (iCloud Drive, Obsidian Sync ou Mac) e ative o plugin. Ou use o BRAT com `szyflinger/kindle`: cada push no `main` testa, compila e publica a release da versão em `manifest.json`.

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
npm run lint
npm test
npm run build   # gera dist/main.js (+ regenera o bookmarklet)
```

O código-fonte do bookmarklet está em `bookmarklet/kindle-export.js`.

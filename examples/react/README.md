# facial-check — exemplos React

App de demonstração (Vite + React) do pacote `facial-check`. Importa o pacote apenas pelos entry points públicos (`facial-check`, `facial-check/react` e `facial-check/detectors`), do mesmo jeito que um app consumidor. O pacote é instalado a partir da raiz do repositório (`"facial-check": "file:../.."`) e usa o build em `dist/`.

**Versão online: [davi9130.github.io/facial-check](https://davi9130.github.io/facial-check/)**, gerada a partir da `main` (veja [Publicar no GitHub Pages](#publicar-no-github-pages)).

| Aba (rota) | O que mostra | APIs usadas |
| --- | --- | --- |
| Detecção (`#/deteccao`) | Câmera, caixa do rosto e métricas de cada frame (olhos, boca, pose, estabilidade) | `useFaceCamera`, `useFaceDetection`, `FaceCamera` |
| Captura (`#/captura`) | Foto do rosto, liberada só quando ele está centralizado, na distância certa e parado | `useFaceCamera().captureFrame`, `useFaceDetection`, `FaceGuide`, `getInstruction` |
| Desafios (`#/desafios`) | 3 desafios aleatórios, alimentados pelos frames da detecção | `useLivenessChallenges`, `useFaceDetection`, `LivenessProgress` |
| Liveness (`#/liveness`) | Fluxo completo pronto para uso, com callbacks, capturas (fotos, foto de frente, GIF e vídeo, com qualidade escolhida na tela), voz e modo debug | `FaceLiveness` (`captures`, `voice`, `onFrame`, `onProgress`), `HeadPoseDetector` |
| Headless (`#/headless`) | Interface própria sobre o hook do fluxo completo | `useFacialCheck` |
| PAD (`#/pad`) | Etapa de PAD depois dos desafios, com um provider fake que devolve o status escolhido na tela | `PresentationAttackDetector`, `PadProvider`, `FaceLiveness` (`padDetector`) |

O seletor **Engine**, no topo, troca entre `face-api.js` (padrão) e MediaPipe em todas as abas. Use o **MediaPipe** para ter todos os desafios: com o face-api.js, o `blink` é pulado (os landmarks dele não acompanham as pálpebras).

### Aba Liveness

- **Capturas.** Seletores de qualidade (baixa, média, alta) para as fotos, o GIF e o vídeo (o vídeo começa desligado). No fim, o painel mostra a foto de frente, o GIF, uma miniatura por desafio e o vídeo, com links para baixar e o tamanho de cada arquivo. Mudar a qualidade reinicia o componente, porque a configuração é lida na montagem.
- **Modo debug.** Mostra ao vivo o FPS, yaw / pitch / roll, a posição de frente aprendida, o yaw relativo (numa barra com a faixa de repouso de ±8° e o limiar de giro de ±16°), se a cabeça está parada, o desafio e o progresso, a dica atual, boca / sorriso / olhos, a luz do rosto e do fundo, e as issues. Serve para calibrar os limiares com rostos reais: anote os valores quando algo não for detectado. Os valores de pose vêm de um `HeadPoseDetector` do próprio painel, com os padrões do SDK.
- **Voz.** "Ler instruções em voz alta" liga a opção `voice` (Web Speech API, no idioma da interface).

## Como rodar

Requisitos: Node 18+ e um navegador com câmera.

```bash
# 1. Na raiz do repositório: instalar e gerar o build do pacote
npm install
npm run build

# 2. No exemplo
cd examples/react
npm install
npm run setup   # baixa/copia os modelos para public/ (uma vez)
npm run dev     # http://localhost:5173
```

Depois de alterar o código do pacote, rode `npm run sdk:build` (ou `npm run build` na raiz) e recarregue a página.

### Modelos

`npm run setup` (`scripts/setup-models.mjs`) coloca em `public/` os arquivos descritos em [`models/README.md`](../../models/README.md):

- `public/models/`: pesos do face-api.js 0.22.2 (`tiny_face_detector`, `face_landmark_68` e `face_landmark_68_tiny`, licença MIT, baixados do repositório do face-api.js) e `face_landmarker.task` do MediaPipe (Apache 2.0, baixado do storage do Google);
- `public/mediapipe/wasm/`: runtime wasm copiado de `@mediapipe/tasks-vision`, na mesma versão usada pelo pacote.

Os arquivos não são versionados (estão no `.gitignore`). Arquivos que já existem são mantidos; use `npm run setup -- --force` para baixar de novo, por exemplo depois de atualizar `@mediapipe/tasks-vision`. Os caminhos usados pelo app ficam em `src/engine.ts`.

Só os modelos são baixados. Os frames da câmera são processados no navegador e nunca são enviados. As capturas da aba Liveness (fotos, GIF, vídeo) ficam só na memória da aba e somem ao recarregar.

### Câmera: localhost ou HTTPS

O navegador só libera `getUserMedia` em contexto seguro. `http://localhost` conta como seguro, então `npm run dev` funciona direto na sua máquina.

Para abrir de outro aparelho (por exemplo, um celular na mesma rede), sirva por HTTPS:

```bash
# Uma vez: gerar um certificado local confiável (https://github.com/FiloSottile/mkcert)
mkcert -install
mkdir -p certs
mkcert -key-file certs/key.pem -cert-file certs/cert.pem localhost 127.0.0.1 ::1 <IP-da-sua-máquina>

npm run dev:https   # https://<IP-da-sua-máquina>:5173
```

No celular, o certificado só é aceito se a CA do mkcert estiver instalada nele (veja `mkcert -CAROOT`). Sem isso, o navegador mostra um aviso de segurança, que pode ser aceito manualmente para testes.

Outros scripts: `npm run build` (typecheck + build de produção em `dist/`) e `npm run preview`.

## Publicar no GitHub Pages

O workflow [`Demo (GitHub Pages)`](../../.github/workflows/pages.yml) publica este exemplo a cada push na `main`. Também dá para rodar à mão, em **Actions → Demo (GitHub Pages) → Run workflow**. Ele:

1. gera o build do SDK na raiz (`npm ci && npm run build`);
2. instala o exemplo e baixa os modelos (`npm ci && npm run setup`);
3. gera o site com `BASE_PATH=/<repo>/` e publica `dist/` no GitHub Pages.

**Configuração (uma vez):** em **Settings → Pages → Build and deployment → Source**, escolha **GitHub Actions**. O endereço aparece no passo de deploy do workflow.

**Subpasta.** Num site de projeto do GitHub Pages, o app fica em `/<repo>/`, não na raiz do domínio. O `vite.config.ts` lê a base de `BASE_PATH` (padrão `/`), e o `src/engine.ts` monta os caminhos dos modelos com `import.meta.env.BASE_URL`. Para testar localmente do mesmo jeito que o Pages serve:

```bash
BASE_PATH=/facial-check/ npm run build
BASE_PATH=/facial-check/ npm run preview   # http://localhost:4173/facial-check/
```

**Para quem for testar:** o site é público (qualquer pessoa com o link abre) e servido por HTTPS, então a câmera funciona no celular sem certificado. Tudo roda no navegador de quem acessa, e nenhuma imagem é enviada.

## Observações

- **Desafios não são antifraude.** Completar os movimentos só mostra que alguém fez os movimentos pedidos. Uma foto ou um vídeo pode passar. A proteção contra ataques de apresentação depende de um provider PAD real.
- **O provider da aba PAD é fake.** Ele não analisa nada e serve só para mostrar o contrato `PadProvider` e o resultado em `result.pad`. A opção "Erro no provider" mostra que uma falha vira `INCONCLUSIVE`, nunca `NO_ATTACK_DETECTED`. Um provider real que envie frames para um servidor precisa do consentimento do usuário (dado biométrico, LGPD).
- **Configuração lida na montagem.** Hooks e `FaceLiveness` leem a configuração quando montam. Por isso o app troca a `key` do exemplo ao mudar de engine (e, na aba PAD, ao mudar a resposta do provider).
- **Relógio compartilhado na aba Desafios.** O `ChallengeManager` usa `Date.now` e o `useFaceDetection` usa `performance.now` por padrão. O exemplo passa `now: Date.now` para a detecção, para que os timeouts dos desafios sejam medidos no mesmo relógio dos frames.

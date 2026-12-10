# Contas da casa — app Android

App Android (APK) do **Contas da casa** (`apps/contas/`). É uma "casca" feita com **Capacitor 9**:
uma janela própria, sem barra do navegador, que abre **https://lsw-contas.vercel.app**.
Telas, login e dados continuam vindo do site (Vercel + Neon). Mudou o site → o app já mostra, sem APK novo.

## Quando gerar um APK novo
Só quando mudar algo do app em si: nome, ícone, endereço (`capacitor.config.json`) ou plugins.
Qualquer push em `apps/contas-android/**` roda o workflow `.github/workflows/contas-android.yml`, que publica
o APK em **Releases** (`contas-da-casa.apk`). Também dá para rodar à mão em Actions › "App Android" › Run workflow.

## Como instalar no celular
1. No celular, abra o GitHub (logado) › repositório `lsw-manager` › **Releases** › a mais recente.
2. Baixe `contas-da-casa.apk` e toque no arquivo.
3. Se o Android pedir, permita "instalar apps desconhecidos" para o navegador ou o app de arquivos.
4. Abra **Contas da casa** e entre com o seu usuário e senha de sempre.

## Peças
- `capacitor.config.json` — id `br.lsw.contas`, nome, endereço do site, barras do sistema (`insetsHandling: css`,
  o site recebe `--safe-area-inset-*` e usa no CSS).
- `www/index.html` — tela "sem internet" (o app precisa de conexão).
- `assets/` — ícone e tela de abertura; `npx capacitor-assets generate --android` gera os tamanhos em `android/`.
- `android/chave/contas.keystore` — chave que assina o APK (sempre a mesma, para instalar versão nova por cima).
  Não guarda dado nenhum. Para trocar por uma chave secreta: segredos `ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` no GitHub (trocar a chave obriga a
  desinstalar o app uma vez).
- Botão "voltar" do celular: tratado no site (`apps/contas/js/contas.js`, plugin App): fecha janela/menu, volta para Mês, depois sai.

## Comandos (Node 24+)
```
npm ci
npx cap sync android
cd android && ./gradlew assembleRelease   # precisa do Android SDK e Java 21
```

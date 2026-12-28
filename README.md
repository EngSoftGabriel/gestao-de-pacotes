# Diario Universe

Aplicação de gestão de encomendas para portarias, com leitura OCR de etiquetas, acompanhamento de retirada, relatórios PDF e interface instalável em Android/iOS.

## Requisitos

- Node.js 18 ou superior
- PostgreSQL 15 ou compatível, incluindo Neon

## Executar localmente

1. Instale as dependências com `npm install`.
2. Crie o banco no Neon e execute `server/schema.sql` nele.
3. Copie `.env.example` para `.env` e configure `DATABASE_URL` com a connection string do Neon.
4. Em um terminal, execute `npm run server`.
5. Em outro terminal, execute `npm run dev` e abra a URL indicada pelo Vite.

Se a API ou o PostgreSQL ainda não estiverem configurados, a interface funciona em modo demonstração e mantém os registros no navegador.

## Produção

Execute `npm run build` para gerar a interface em `dist/`. Depois, `npm start` inicia a API e também serve os arquivos de produção. Configure o servidor para usar HTTPS antes de disponibilizar o app fora da máquina local.

### Vercel

O projeto inclui uma função serverless em `api/index.js`. No projeto da Vercel, configure estas variáveis de ambiente:

- `DATABASE_URL`: connection string PostgreSQL do Neon, incluindo `?sslmode=require`
- `AUTH_LOGIN`: login do aplicativo
- `AUTH_PASSWORD`: senha do aplicativo
- `AUTH_NAME`: nome exibido no aplicativo
- `APP_URL`: URL pública do frontend usada nos links de convite

No painel do Neon, copie a connection string do banco e cole em `DATABASE_URL` na Vercel. Após configurar a variável, faça o deploy novamente.

O botão **Baixar app** instala a aplicação como PWA em dispositivos compatíveis. No iPhone/iPad, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**. Isso instala a versão web; não gera pacotes nativos `.apk` ou `.ipa`.

## Funcionalidades

- Cadastro e edição de encomendas com foto, leitura OCR em português/inglês e campos revisáveis.
- Usuários persistidos no banco, convidados pelo administrador e com senha protegida por hash.
- Registro opcional do porteiro, unidade, transportadora e código de rastreio.
- Marcação da encomenda como entregue ao morador, com data e hora.
- Busca, filtros, remoção e resumo das encomendas.
- Exportação de relatório diário, semanal ou mensal em PDF.
- Tema claro/escuro e instalação como PWA.


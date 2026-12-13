# Package Universe

Aplicação de gestão de encomendas para portarias, com leitura OCR de etiquetas, acompanhamento de retirada, relatórios CSV e interface instalável em Android/iOS.

## Requisitos

- Node.js 18 ou superior
- MySQL 8 ou compatível

## Executar localmente

1. Instale as dependências com `npm install`.
2. Crie o banco e a tabela executando `server/schema.sql` no MySQL.
3. Copie `.env.example` para `.env` e ajuste as credenciais do banco.
4. Em um terminal, execute `npm run server`.
5. Em outro terminal, execute `npm run dev` e abra a URL indicada pelo Vite.

Se a API ou o MySQL ainda não estiverem configurados, a interface funciona em modo demonstração e mantém os registros no navegador.

## Produção

Execute `npm run build` para gerar a interface em `dist/`. Depois, `npm start` inicia a API e também serve os arquivos de produção. Configure o servidor para usar HTTPS antes de disponibilizar o app fora da máquina local.

### Vercel

O projeto inclui uma função serverless em `api/index.js`. No projeto da Vercel, configure estas variáveis de ambiente:

- `DB_HOST`: host público do MySQL
- `DB_PORT`: porta do MySQL
- `DB_USER`: usuário do MySQL
- `DB_PASSWORD`: senha do MySQL
- `DB_NAME`: nome do banco
- `AUTH_LOGIN`: login do aplicativo
- `AUTH_PASSWORD`: senha do aplicativo
- `AUTH_NAME`: nome exibido no aplicativo

O banco MySQL precisa ser acessível pela internet. Um MySQL local não pode ser acessado pela Vercel. Após configurar as variáveis, faça o deploy novamente.

O botão **Baixar app** instala a aplicação como PWA em dispositivos compatíveis. No iPhone/iPad, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**. Isso instala a versão web; não gera pacotes nativos `.apk` ou `.ipa`.

## Funcionalidades

- Cadastro e edição de encomendas com foto, leitura OCR em português/inglês e campos revisáveis.
- Registro opcional do porteiro, unidade, transportadora e código de rastreio.
- Marcação da encomenda como entregue ao morador, com data e hora.
- Busca, filtros, remoção e resumo das encomendas.
- Exportação de relatório diário, semanal ou mensal em CSV.
- Tema claro/escuro e instalação como PWA.


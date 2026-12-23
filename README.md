# GoPonto

PWA de uso individual para registro de ponto e acompanhamento do banco de horas. O app usa e-mail e senha do Supabase Auth. O histórico fica no Postgres e as marcações offline são sincronizadas quando a conexão volta.

## Recursos

- Quatro batidas diárias, edição manual e importação em lote por texto.
- Meio período com as opções **Descontar** e **Folga**.
- Histórico em lista ou calendário, filtros por período e ciclos trimestrais.
- Jornada de 8h58 com almoço previsto de 1h10 até 30/11/2026. A partir de 01/12/2026, jornada de 8h24 com almoço de 1h30.
- Alertas de intervalo e jornada, calculadora, lembretes e exportação de agenda.
- Backup em JSON, restauração e limpeza de todos os ciclos com confirmação.

## Compilar e testar

Use Node.js 24 com npm e Bash. O projeto não tem dependências externas de execução.

```sh
npm test
```

O comando compila a aplicação, valida o módulo e testa cálculos, importação, sincronização e autenticação. Os testes de integração simulam os serviços externos.

Para gerar apenas o Worker, execute `npm run build`. O arquivo `dist/server/index.js` inclui os arquivos da PWA e atende a API no mesmo domínio. Uma hospedagem somente de arquivos estáticos, como GitHub Pages, não executa essa API.

## Configurar uma instalação nova

1. Crie um projeto Supabase. Ative a autenticação por e-mail e senha. Configure a URL do site e os redirecionamentos de confirmação e recuperação para a raiz da aplicação, com a barra final.
2. Gere um segredo aleatório de 32 bytes em hexadecimal e calcule o SHA-256 do **texto** desse segredo. Guarde o segredo no ambiente do servidor. Substitua `TOKEN_SHA256` em uma cópia local de `database/schema.sql` somente pelo hash hexadecimal.
3. No banco novo, execute o SQL preparado e depois `database/portal.sql`. Os scripts criam as tabelas, a consulta de saldos, as políticas de acesso e as funções de sincronização. Não reaplique os scripts em um banco que já tenha essas estruturas.
4. Configure as variáveis abaixo no servidor. O arquivo `.env.example` documenta os nomes. O Worker recebe os valores pelo parâmetro `env`.
5. Publique o módulo em um ambiente compatível com Cloudflare Workers, com HTTPS e acesso privado. Em instalações do Sites, use o identificador da sua instalação em `.openai/hosting.json`, conforme `hosting.example.json`.
6. Abra o app, escolha **Criar conta**, confirme o e-mail e vincule a conta ao histórico. Mantenha o acesso restrito ao proprietário, em especial antes do primeiro vínculo. A aplicação atende a um único titular.

| Variável | Valor |
| --- | --- |
| `SUPABASE_URL` | URL HTTPS do projeto Supabase |
| `GOPONTO_SITE_URL` | Origem HTTPS da aplicação para os links de e-mail |
| `GOPONTO_API_KEY` | Chave publicável do Supabase |
| `GOPONTO_DB_TOKEN` | Segredo original usado para gerar o hash do banco |

As chaves e os registros pessoais não fazem parte deste repositório. O arquivo `database/google-legacy.txt` mantém a compatibilidade com a antiga importação por planilha. Ele é dispensável em uma instalação nova.

## Organização

- `client/` contém as telas, o cálculo de horas, a importação e o service worker.
- `worker/` contém a API e o servidor de arquivos.
- `database/` contém os scripts de banco e a integração legada.
- `scripts/` contém a compilação e a validação do módulo.
- A licença das fontes está em `client/OFL.txt`.

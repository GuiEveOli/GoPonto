# GoPonto

PWA de uso individual para registro de ponto e acompanhamento do banco de horas. O app usa e-mail e senha do Supabase Auth. O histórico fica no Postgres e as marcações offline são sincronizadas quando a conexão volta.

## Recursos

- Quatro batidas diárias, edição manual e importação em lote por texto.
- Meio período com as opções **Descontar** e **Folga**.
- Histórico em lista ou calendário, filtros por período e ciclos trimestrais.
- Jornada de 8h48 com almoço previsto de 1h10 até 30/11/2026. A partir de 01/12/2026, jornada de 8h24 com almoço de 1h30.
- Previsão de recuperação a partir do saldo atual, faltas integrais/parciais e extras diárias, com estimativa de data e saldo no fim do ciclo.
- Alertas de intervalo e jornada, calculadora, lembretes e exportação de agenda.
- Backup em JSON, restauração e limpeza de todos os ciclos com confirmação.

## Compilar e testar

Use Node.js 24 com npm e Bash. O projeto não tem dependências externas de execução.

```sh
npm ci
npm test
```

O comando compila a aplicação, valida o módulo e testa cálculos, importação, sincronização e autenticação. Os testes de integração simulam os serviços externos.

Para gerar apenas o Worker, execute `npm run build`. O arquivo `dist/server/index.js` inclui os arquivos da PWA e atende a API no mesmo domínio. Uma hospedagem somente de arquivos estáticos, como GitHub Pages, não executa essa API.

## Deploy na Vercel

Importe o repositório com a raiz do projeto em `./` e o preset **Other**. Deixe desativadas as substituições manuais de build e de pasta de saída. O `vercel.json` já define `npm run build` e `client`. A função Node.js em `api/portal.js` atende `/api/portal` usando a mesma lógica do Worker.

Em **Settings → Environment Variables**, configure o ambiente Production e faça um novo deploy após salvar. Não coloque segredos em arquivos versionados.

| Nome | Valor |
| --- | --- |
| `SUPABASE_URL` | URL HTTPS do projeto Supabase |
| `GOPONTO_API_KEY` | Chave publicável do Supabase |
| `GOPONTO_DB_TOKEN` | Segredo do GoPonto correspondente ao hash autorizado no banco |
| `GOPONTO_SITE_URL` | URL HTTPS de produção, sem caminho, por exemplo `https://seu-app.vercel.app` |
| `GOPONTO_OWNER_EMAIL` | E-mail do único titular autorizado a cadastrar e usar o app |

No Supabase, mantenha a confirmação de e-mail ativada. Em **Authentication → URL Configuration**, adicione a URL de produção com a barra final às URLs de redirecionamento. Para uma instalação nova, configure também a Site URL.

Se o banco já existe, preserve as tabelas e use as credenciais desse banco. A senha de login, o token de banco e a chave publicável são valores diferentes. Arquivos locais e marcações ainda pendentes no domínio anterior não passam automaticamente de um navegador para outro. Sincronize o domínio antigo antes de mudar.

## Configurar uma instalação nova

1. Crie um projeto Supabase. Ative a autenticação por e-mail e senha. Configure a URL do site e os redirecionamentos de confirmação e recuperação para a raiz da aplicação, com a barra final.
2. Gere um segredo aleatório de 32 bytes em hexadecimal e calcule o SHA-256 do **texto** desse segredo. Guarde o segredo no ambiente do servidor. Substitua `TOKEN_SHA256` em uma cópia local de `database/schema.sql` somente pelo hash hexadecimal.
3. No banco novo, execute o SQL preparado e depois `database/portal.sql`. Os scripts criam as tabelas, a consulta de saldos, as políticas de acesso e as funções de sincronização. Não reaplique os scripts em um banco que já tenha essas estruturas.
4. Configure as variáveis da hospedagem no servidor. O arquivo `.env.example` documenta os nomes. O Worker recebe os valores pelo parâmetro `env`.
5. Para a Vercel, siga a seção de deploy acima. Para Cloudflare, publique o módulo em um ambiente compatível com Cloudflare Workers, com HTTPS e acesso privado. Em instalações do Sites, use o identificador da sua instalação em `.openai/hosting.json`, conforme `hosting.example.json`.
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

## API do widget · fase 1

Use `POST /api/portal` por HTTPS com os cabeçalhos `Content-Type: application/json` e
`x-goponto-client: 2`. As operações usam a sessão existente do titular vinculado.
O widget do Scriptable usa uma credencial de aparelho, conforme as fases 2 e 3 abaixo.
Não grave a sessão em arquivos versionados. O segredo do banco fica no servidor.

### Consultar

Envie `{"op":"widget_status","access":"<sessão>"}`. A consulta não cria registros.
Exemplo de resumo durante o expediente em São Paulo, com saldo de 91 minutos no ciclo.

```json
{
  "date": "2026-12-30", "time": "16:00", "generation": 3,
  "revision": "b31c82cb-36d9-4189-80e7-8928bf30e488",
  "status": "working", "kind": "Trabalho", "punches": ["08:00","12:00","13:30"],
  "workedMinutes": 390, "targetMinutes": 504, "remainingMinutes": 114,
  "balanceMinutes": 91, "cycle": ["2026-11-26","2027-02-25"],
  "expectedExit": "17:54", "nextAction": "exit", "buttonLabel": "Encerrar jornada",
  "canPunch": true, "reason": null, "warnings": []
}
```

O saldo segue o ciclo do PWA e inclui a transferência inicial. A jornada aberta ainda não entra no saldo.
`revision` vale `""` em um dia sem histórico. Uma remoção mantém a versão do evento de exclusão.
A API reutiliza a sincronização do Supabase no servidor e só devolve o resumo ao dispositivo.
Não é preciso mudar o SQL de uma instalação que já usa `database/portal.sql`.

### Registrar

Somente ao tocar no botão habilitado, copie `date`, `generation`, `revision` e `nextAction`
do resumo exibido. Gere um UUID por toque e preserve o pedido até receber a confirmação.

```json
{
  "op": "widget_punch", "access": "<sessão>",
  "date": "2026-12-30", "generation": 3,
  "revision": "b31c82cb-36d9-4189-80e7-8928bf30e488",
  "nextAction": "exit", "requestId": "f3563249-f9cc-455f-ac47-b2702e79961b"
}
```

A sequência é `entry`, `lunch_start`, `lunch_end`, `exit`. O servidor determina a hora
na chegada do pedido em `America/Sao_Paulo`. A resposta 200 traz o resumo atualizado e
`receipt` com `requestId`, `action`, `date` e `time` da batida confirmada.
Se o servidor já registrou o mesmo pedido, devolve o comprovante original.

| Resposta | Conduta no widget |
| --- | --- |
| 400 · invalid | Corrija os campos enviados. Não envie um horário ou uma lista de eventos. |
| 401 · session / 403 · account | Renove a sessão ou verifique o titular vinculado. |
| 409 · changed | Atualize o resumo. Exija um novo toque para outra ação. |
| 409 · complete / non_working_day | Desative o botão para jornada encerrada ou dia bloqueado. |
| 409 · time_order | O último registro está no mesmo minuto ou no futuro. Atualize depois ou corrija no PWA. |
| 503 ou conexão interrompida | Consulte o resumo antes de tentar de novo. Se a batida já aparece, não faça outra. Em caso de reenvio use o mesmo pedido e UUID. |

Uma tentativa que nunca chegou ao servidor só poderá registrar o horário da nova tentativa.
Não reenvie automaticamente uma batida antiga. Ações pendentes locais do PWA só aparecem após sincronizar.

## Vincular um iPhone ao Scriptable · fase 2

### Instalação no servidor

1. Se o GoPonto já usa o portal, execute apenas [database/devices.sql](database/devices.sql) uma vez no editor SQL do Supabase. Em uma instalação nova, a ordem é `schema.sql`, `portal.sql` e `devices.sql`.
2. Publique a aplicação com as variáveis atuais. A migração adiciona uma tabela privada e uma função RPC, sem alterar batidas ou a autenticação existente. Sem a migração, as funções de dispositivos ficam indisponíveis e o PWA continua usando a API original.
3. Execute `npm ci` e `npm test` com Node.js 24 para validar a aplicação localmente. O PGlite é usado só nos testes. O teste cria um PostgreSQL em memória e substitui a autenticação e o transporte HTTP por simulações.

### No iPhone

1. No GoPonto em HTTPS, abra **Configurações → Integrações → Scriptable**. Toque em **Copiar script de vinculação**.
2. No Scriptable, crie um script pelo botão **+**, cole o conteúdo e salve. O endereço do GoPonto já vem preenchido.
3. Volte ao GoPonto, dê um nome ao aparelho e gere o código. Copie o código e execute o script no Scriptable. Confira o domínio e cole o código no campo protegido. Não coloque o código no editor.
4. Toque em **Atualizar** no GoPonto para conferir o aparelho e o último acesso. Use **Revogar** se não reconhecer um dispositivo, trocar de aparelho ou perder o acesso. Sair do PWA não revoga os aparelhos. Antes de substituir um vínculo local, revogue o anterior.

O código vale por 10 minutos, só pode ser usado uma vez e é invalidado ao gerar outro. É possível cancelar um código pendente. O script desta etapa faz apenas a vinculação. Instale o widget em um segundo script conforme as instruções da fase 3.

### Contrato da API

As operações usam os mesmos cabeçalhos e endereço da fase 1.

| Operação | Campos enviados além de `op` | Resultado |
| --- | --- | --- |
| `device_create` | `access`, `name` (1 a 48 caracteres) | `id`, `code`, `expiresAt` |
| `device_list` | `access` | `devices` com ID, nome, data de vínculo, último acesso e vencimento de código pendente |
| `device_revoke` | `access`, `id` | `revoked` para aparelho ou código pendente |
| `device_pair` | `code` | `id`, `name`, `deviceToken` retornado uma única vez |
| `widget_status`, `widget_punch` | Mesmo contrato da fase 1, substituindo `access` por `deviceToken` | Resumo e, na batida, comprovante |

O script grava `{site, id, deviceToken}` em JSON no Keychain sob `GoPonto.device.v1`. A API não recebe senha do Scriptable. O banco recebe apenas hashes dos códigos e credenciais. O token do aparelho permanece válido até revogação, inclusive após sair do PWA. Em caso de `401 device`, vincule novamente. Em caso de `401 pairing`, verifique a lista e gere outro código. A credencial não permite editar histórico, gerenciar aparelhos ou limpar dados.

## Widget do Scriptable · fase 3

O widget usa o vínculo da fase 2. Esta versão não exige nova migração SQL nem novas variáveis de ambiente. Use o Scriptable atualizado com botões interativos em um iPhone com iOS 17 ou posterior.

### Instalação na Tela de Início

1. Se o Scriptable já confirmou o vínculo neste iPhone, não é preciso gerar outro código. Caso contrário, faça a vinculação da fase 2 primeiro.
2. Abra **Configurações → Integrações → Scriptable** no GoPonto. Em **3. Adicione o widget**, toque em **Copiar script do widget**. O arquivo correspondente é [GoPonto-Widget.js](client/GoPonto-Widget.js).
3. No Scriptable, toque em **+** e cole em um novo script chamado **GoPonto**. Mantenha o script de vinculação separado. Salve e execute uma vez para conferir a prévia média. A execução manual só consulta a jornada.
4. Na Tela de Início do iPhone, mantenha pressionada uma área vazia, abra a galeria de widgets e adicione o **Scriptable** no tamanho médio. Mantenha o widget pressionado, escolha **Editar Widget** e selecione **GoPonto** no campo **Script**. Deixe o parâmetro vazio.
5. Confira as batidas e o saldo. A seta pede uma nova consulta. Use o botão verde apenas ao registrar uma batida real. A confirmação inclui o horário do servidor. Se o botão ainda estiver indisponível no minuto seguinte, toque na seta.

Para atualizar o script depois de uma alteração no projeto, substitua o conteúdo do script **GoPonto** pela nova cópia. O vínculo permanece salvo no Keychain.

| Tamanho | Conteúdo |
| --- | --- |
| Pequeno | Status, última batida e ação principal ou atualização |
| Médio | Quatro horários, banco do ciclo, progresso, saída prevista, ação e atualização |
| Grande | Resumo médio com situação da jornada, tempo restante e aviso quando disponível |

### Comportamento

- O botão leva a data, a geração do histórico, a versão do dia, a ação exibida e um identificador de pedido. O servidor valida esses valores e registra a hora de São Paulo. Um toque repetido no mesmo botão conserva o identificador. Uma edição concorrente requer revisar a jornada antes de tocar novamente.
- A credencial é lida de `GoPonto.device.v1`. A última consulta é salva separadamente em `GoPonto.summary.v1`, vinculada ao aparelho e ao endereço do site. Na falta de conexão, um resumo com até 12 horas pode ser exibido apenas para consulta. Uma recusa de acesso remove o resumo salvo.
- Se a confirmação de uma batida falhar, o script consulta o servidor sem repetir a gravação. Confira os horários antes de um novo toque. Sem conexão, use a função offline do PWA e sincronize antes de voltar ao widget.
- O iOS decide quando atualizar em segundo plano. Durante a jornada, o servidor sugere a próxima leitura em até 15 minutos, antecipando a consulta perto das mudanças de estado. O script solicita nova leitura em 1 minuto para horários repetidos, 5 minutos após falha e até 60 minutos após o encerramento ou em dia bloqueado.
- `npm test` executa o script com as APIs do Scriptable simuladas, o Worker compilado e PostgreSQL em memória. Para validar no iPhone, confira a prévia, a atualização e o próximo registro real no histórico do PWA após sincronizar.

## Regras de jornada no widget · fase 4

O PWA e a API usam a função `punchPlan` de `client/core.js` para decidir a próxima batida, horários, avisos e saldo. Os campos da fase 3 continuam disponíveis. A nova versão dispensa migração SQL e mantém a vinculação do iPhone.

Para atualizar, abra **Configurações → Integrações → Scriptable → Copiar script do widget** após a publicação. Substitua o conteúdo do script **GoPonto** no Scriptable, salve e execute uma vez. Use a seta no widget para consultar os dados atualizados. Não execute novamente o script de vinculação.

| Situação | O que aparece |
| --- | --- |
| Antes do almoço | Horário limite para a pausa e aviso nos últimos 10 minutos antes de atingir 6h seguidas. |
| Durante o almoço | Retorno sugerido pela escala. O widget grande também mostra a duração da pausa e a janela entre 1h e 2h. |
| Após o retorno | A saída limite considera o primeiro limite atingido entre 6h seguidas e 10h trabalhadas. O widget grande mostra quanto ainda pode ser feito de extra. |
| Dia encerrado | Saldo do dia separado do banco trimestral. As horas do dia entram no banco quando a jornada é concluída. |
| Meio período | A opção Folga completa o crédito da jornada. Descontar computa só o tempo trabalhado. A decisão continua no PWA. |

Para uma jornada normal de 8h24 com almoço previsto de 1h30, o teto diário de 10h permite até 1h36 de extra. Se o primeiro turno durou 3h, o limite de 6h no segundo turno reduz a extra possível para 36 minutos. Os dias anteriores a dezembro de 2026 mantêm a escala de 8h48 e intervalo previsto de 1h10.

Os alertas de intervalo e jornada são informativos. O registro continua disponível para salvar o horário real mesmo após ultrapassar um limite. Horários repetidos ou fora de ordem, um dia já encerrado e dias registrados como folga, férias ou outros tipos sem trabalho não aceitam outra batida. Um fim de semana sem registro prévio permite iniciar uma jornada Extra. O widget exibe a última consulta e os avisos dependem das atualizações que o iOS permite.

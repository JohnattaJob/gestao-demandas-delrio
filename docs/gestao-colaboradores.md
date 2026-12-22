# Gestão de colaboradores

Configurações aparece para administradores ativos e para usuários ativos com permissão individual. Gestores e colaboradores começam sem essa permissão. Para conceder ou revogar, abra Colaboradores → Editar acesso → Exibir Configurações, revise e confirme. A permissão libera Áreas e Minha conta. Quem não vê Configurações pode usar Esqueci minha senha na tela de login.

A interface consulta o acesso no carregamento, ao voltar à janela e a cada 30 segundos com a seção aberta. A inativação suspende o acesso. Revogue a permissão se não quiser restabelecê-la na reativação.
Somente administradores ativos veem a gestão e podem convidar ou solicitar a redefinição de outra conta. O titular define a senha no portal.

1. Escolha **Novo colaborador**, informe nome e e-mail e confira o endereço antes de enviar. O convite é enviado imediatamente. O perfil inicial criado pelo gatilho existente é Colaborador, sem áreas. O acesso básico pode começar assim que o convite for aceito.
2. Selecione **Editar acesso** na lista filtrada e confira o nome. Escolha o perfil, as áreas, a situação e a permissão de estoque. Administradores já gerenciam o estoque. Revise o resumo e confirme. As gravações de cadastro, estoque e acesso à seção são independentes. Se uma falhar, atualize a lista e confira o que já foi salvo.
3. Na aba **Colaboradores**, selecione o ícone de chave na coluna **Ações**, confira o destinatário e escolha **Enviar link**. O titular deve abrir o e-mail e definir a senha. Para contas inativas, confira a situação antes de reativar. Desativar mantém o histórico.
4. Para o primeiro acesso, abra o link de convite em uma janela sem sessão de outro usuário. Defina e confirme a senha e entre novamente.

## Homologação e publicação

Execute uma vez supabase/migration_settings_access.sql no SQL Editor do projeto de homologação. A tabela de permissões começa vazia. Confira se o menu fica oculto para gestor e colaborador, conceda acesso individual e teste a revogação. Confira também que o acesso delegado não mostra a aba Colaboradores nem Auditoria e que as operações administrativas permanecem bloqueadas. Aplique a migração na produção somente após homologação e antes da nova interface.

- Use um projeto Supabase de teste, com remetente e SMTP configurados e conta de teste autorizada. Confirme o gatilho on_auth_user_created e as RPCs admin_update_profile_areas e admin_set_stock_permission com validação administrativa no banco. Não execute schema.sql sobre um banco existente.
- Configure a URL permitida de redirecionamento do Auth com a origem do portal e barra final. Os modelos de convite e recuperação devem conservar o link de confirmação do Supabase e o fluxo implícito, com type=invite ou type=recovery. O cliente usa sessão por aba.
- A função usa as variáveis padrão do Supabase no servidor. Nunca configure a chave de serviço no navegador ou no Cloudflare do portal. Na homologação, ajuste PORTAL_URL na função para a origem exata usada no teste, sem caminho. O padrão de produção é https://portaltrademkt.com.br. Não use a origem local no projeto de produção.
- Execute na raiz com Node 24, dependências instaladas e Supabase CLI autenticada. Substitua o identificador pelo do projeto de homologação e confira as variáveis públicas do frontend antes de iniciar.

~~~powershell
node --test tests/gestao-colaboradores.test.mjs
npx --no-install tsc --noEmit
deno check supabase/functions/gestao-colaboradores/index.ts
npx supabase functions deploy gestao-colaboradores --project-ref <REF_HOMOLOGACAO>
npm run dev:vinext
~~~

Teste o acesso como colaborador e gestor, o convite de uma caixa de teste, o primeiro login, a edição de áreas e estoque, a inativação, a reativação e a recuperação por e-mail. Valide a persistência após recarregar e a ausência de alterações na sessão do administrador. O retorno do serviço de e-mail não garante entrega. Não repita um convite sem verificar a lista.

Após homologar, publique a função no projeto correto antes da interface. Use a compilação já validada para o Worker, com as variáveis públicas carregadas. Para reverter, restaure o Worker anterior e retire a função se necessário. Convites já enviados e alterações de usuários persistem.

## Retomada na homologação local existente

Com o Docker local iniciado e os perfis fictícios já cadastrados por `scripts/contas-homologacao.mjs`, execute na raiz do repositório:

~~~powershell
node --test tests/gestao-colaboradores.test.mjs tests/settings-access.test.mjs
node tests/validar-acesso-local.mjs --existente
~~~

O segundo comando verifica o contêiner de homologação na porta 55322, os perfis de teste, as políticas de leitura, a concessão e a revogação de acesso. Executa o ensaio dentro de uma transação com ROLLBACK e compara as permissões antes e depois. Não inicia serviços nem envia convites. Se faltar uma conta de teste, confira os cadastros existentes antes de seguir. Não execute a preparação de banco vazio sobre essa instalação.

As prévias da Cloudflare podem apontar para o Supabase de produção. Para testar a gestão de contas, use a interface local na porta 3000 com a API local na porta 55321 e a função local configurada para essa origem. Confira os e-mails de teste no Mailpit local.

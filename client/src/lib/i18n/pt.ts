import type { Messages } from "./types";

const numberFormat = new Intl.NumberFormat("pt");

/**
 * Portuguese adjectives agree in number with the noun they modify, like
 * Spanish — but unlike Spanish, `pluralRules.select(count)` returns "one" for
 * both 0 and 1 in Portuguese (CLDR classifies 0 with the singular form here),
 * so only counts of 2 or more take the plural form.
 */
const pluralRules = new Intl.PluralRules("pt");

function pluralize(count: number, singular: string, plural: string): string {
  return pluralRules.select(count) === "one" ? singular : plural;
}

export const pt = {
  common: {
    skipToContent: "Saltar para o conteúdo",
    cancel: "Cancelar",
    close: "Fechar",
    confirm: "Confirmar",
    delete: "Excluir",
    retry: "Tentar novamente",
    copy: "Copiar",
    copied: "Copiado!",
    copyLink: "Copiar link",
    share: "Compartilhar",
    userAltFallback: "Usuário",
    respondToThreadRootFirst: "Responda primeiro à raiz do tópico",
    errorTitle: "Erro",
    accessDeniedMessage: "Você não pode acessar esta página sem fazer login.",
    settingsLoadErrorTitle: "Não foi possível carregar as configurações",
    switchedToAccount: (handle: string) => `Você mudou para @${handle}`,
    shortcuts: {
      title: "Atalhos de teclado",
      home: "Início",
      login: "Entrar",
      messages: "Mensagens",
      responses: "Respostas",
      settings: "Configurações",
      customise: "Personalizar",
      focusCycleCards: "Focar / percorrer cartões",
      navigateCards: "Navegar entre cartões",
      closeExpandedCard: "Fechar cartão expandido",
    },
  },
  responsesPage: {
    notLoggedInMessage: "Faça login para ver suas respostas.",
    emptyTitle: "Nenhuma resposta ainda",
    emptyBody: "As perguntas que você responder a partir de agora ficarão guardadas aqui.",
    unavailableTitle: "As respostas ainda não estão disponíveis",
    unavailableBody:
      "Elas ficam em um espaço privado da sua conta, e o servidor da sua conta ainda não tem um.",
    remove: "Remover resposta",
    removeConfirmTitle: "Remover resposta?",
    removeConfirmMessage: "Ela será removida do seu histórico. O post continua no ar.",
    removeErrorTitle: "Erro ao remover resposta",
    likes: "Curtidas",
    reposts: "Reposts",
    replies: "Respostas",
    postUnavailable: "Post indisponível",
    pin: "Fixar resposta",
    unpin: "Desafixar resposta",
    unpinToRemove: "Desafixe para remover",
    pinErrorTitle: "Erro ao fixar resposta",
    refresh: "Atualizar",
  },
  messagesPage: {
    themeUpdateErrorTitle: "Erro ao atualizar o tema",
    addExamplesErrorTitle: "Erro ao adicionar exemplos",
    deleteErrorTitle: "Erro ao excluir mensagem",
    threadReplyTitle: "Adicionado ao tópico!",
    responseSentTitle: "Resposta enviada!",
    responseErrorTitle: "Erro ao responder",
    emptyResponseTitle: "Resposta vazia",
    emptyResponseMessage: "A resposta não pode estar vazia.",
    imageRenderFailedTitle: "Erro ao gerar a imagem",
    imageRenderFailedMessage: "Não foi possível gerar a imagem da pergunta.",
    notLoggedInTitle: "Você não está logado",
    notLoggedInMessage: "Faça login para ver suas mensagens.",
    heading: "Mensagens",
    noMessagesTitle: "Nenhuma pergunta ainda",
    noMessagesBody: "Compartilhe seu link e a primeira pergunta anônima vai chegar aqui.",
    addExampleMessages: "Adicionar mensagens de exemplo",
    deleteConfirmTitle: "Confirmar exclusão",
    deleteConfirmMessage:
      "Tem certeza de que deseja excluir esta mensagem? Esta ação não pode ser desfeita.",
    threadReplyPosted: "Adicionado ao tópico.",
    responsePosted: "Sua resposta foi publicada.",
    welcomeBackTitle: "Bem-vindo de volta!",
    welcomeBackMessage: "Você fez login com sucesso.",
  },
  inboxLinkCard: {
    eyebrow: "Link da sua caixa de entrada · público",
  },
  postingPreferences: {
    title: "Preferências de publicação",
    appendProfileLink: {
      label: "Anexar link da caixa de entrada automaticamente",
      shortLabel: "Link da caixa",
      description: "Adiciona seu link a cada publicação. Reduz o limite de caracteres.",
    },
    useGradients: {
      label: "Fundos de tinta",
      description: "Cartões azul-marinho com texto branco. Desative para cartões de papel.",
    },
    includeQuestionAsImage: {
      label: "Pergunta como imagem",
      shortLabel: "Pergunta como imagem",
      description: "Gera uma imagem compartilhável com texto alternativo automático.",
    },
    confirmBeforeDelete: {
      label: "Confirmar antes de excluir",
      description: "Desative se quiser excluir mensagens em massa.",
    },
    autoScrollToMessages: {
      label: "Rolagem automática até as mensagens",
      description: "Rola as mensagens novas para a tela quando são carregadas.",
    },
  },
  questionCard: {
    cannotDeleteThreadRootTooltip: "Desafixe o tópico primeiro",
    cannotDeleteThreadRootLabel: "Não é possível excluir a raiz do tópico",
    cannotDeleteWhilePostingTooltip: "Termine de publicar primeiro",
    cannotDeleteWhilePostingLabel: "Não é possível excluir durante a publicação",
    unpinThreadTooltip: "Desafixar tópico",
    pinAsThreadRootTooltip: "Fixar como raiz do tópico",
    unpinThreadRootLabel: "Desafixar raiz do tópico",
    setAsThreadRootLabel: "Definir como raiz do tópico",
    deleteMessageTooltip: "Excluir mensagem",
    deleteMessageLabel: "Excluir mensagem",
    replyToThread: "↩ Responder ao tópico",
    reply: "↩ Responder",
    openInTooltip: "Abrir esta resposta em outro cliente",
    openInLabel: "Abrir em outro cliente",
  },

  openInPicker: {
    title: "Abrir em…",
    yourDefaultHeading: "Seu padrão",
    recommendedHeading: "Recomendados",
    allHeading: "Todos os clientes",
    openInLabel: (client: string) => `Abrir em ${client}`,
    copyLinkTooltip: "Copiar o link deste cliente",
    copyLinkLabel: (client: string) => `Copiar o link do ${client}`,
    linkCopied: "Link copiado",
    copyFailed: "Não foi possível copiar o link",
    shareUniversalLink: "Compartilhar um link universal",
    shareFailed: "Não foi possível compartilhar o link",
  },
  replyComposer: {
    stillRenderingImage: "Ainda gerando a imagem da sua pergunta…",
    renderingImage: "Gerando a imagem da sua pergunta…",
    posting: "Publicando…",
    stillGoingWakingRenderer: "Ainda em andamento, ativando o gerador de imagens…",
    stillGoing: "Ainda em andamento…",
    responseAriaLabel: "Sua resposta",
    placeholder: "escreva sua resposta…",
    replyToThread: "Responder ao tópico",
    reply: "Responder",
  },
  preferencesBar: {
    open: "Mais configurações",
  },
  imageThemePicker: {
    title: "Tema da imagem",
  },
  themes: {
    image: {
      default: "Citação",
      compressed: "Compacto",
      twitter: "Publicação",
    },
    profileCard: {
      royal: "Tinta",
      aurora: "Aço",
      ember: "Meia-noite",
      verdant: "Papel",
    },
  },
  nav: {
    friendGroups: {
      moots: {
        label: "Amigos mútuos",
        emptyText: (appName: string) => `Você ainda não tem amigos mútuos no ${appName}.`,
      },
      following: {
        label: "Seguindo",
        emptyText: (appName: string) => `Você ainda não tem seguidos unilaterais no ${appName}.`,
      },
      oomfs: {
        label: "Oomfs",
        emptyText: (appName: string) => `Nenhum dos seus seguidores está no ${appName} ainda.`,
      },
    },
    viewingProfile: "Vendo perfil",
    unreadCount: (count: number) =>
      `${numberFormat.format(count)} ${pluralize(count, "não lida", "não lidas")}`,
  },
  appHeader: {
    disableAnimations: "Desativar animações",
    enableAnimations: "Ativar animações",
    toggleColorScheme: "Alternar esquema de cores",
    toggleNavigation: "Mostrar ou ocultar a navegação",
  },
  customisePage: {
    heading: "Personalizar",
    yourPublicProfile: "Seu perfil público",
    profilePrompt: "Frase do perfil",
    profilePromptDescription:
      "O título mostrado acima da sua caixa de mensagem. Deixe em branco para usar «Envie uma mensagem anônima para [você]».",
    profilePromptPlaceholder: "Pergunte-me qualquer coisa…",
    profileCardColour: "Cor do cartão de perfil",
    profileCardColourDescription:
      "O esquema de cores do seu cartão de perguntas. As predefinições selecionadas mantêm o texto e o botão legíveis em todas as opções.",
    languages: "Idiomas",
    appLanguage: "Idioma do app",
    appLanguageDescription:
      "O idioma em que você lê o app: navegação, botões e notificações. Só você vê isso.",
    messageLanguage: "Idioma das mensagens",
    messageLanguageDescription:
      "Idioma da frase, do texto de compartilhamento e do aviso de anonimato mostrado aos visitantes e ao seu público. Sua frase de perfil personalizada tem prioridade sobre esta configuração.",
    messageIntake: "Recebimento de mensagens",
    inbox: "Caixa de entrada",
    inboxDescription:
      "Desative para parar de receber novas mensagens mantendo sua conta, histórico e configurações intactos. Os visitantes verão um estado de «não aceita mensagens».",
    profanityFilter: "Filtro de palavrões",
    profanityFilterDescription:
      "Quando ativado, as mensagens recebidas são filtradas com listas de palavras em inglês, espanhol, português, alemão e francês - cada mensagem é verificada nos cinco idiomas, qualquer que seja o idioma configurado no app. Mensagens sinalizadas são descartadas silenciosamente - quem envia vê uma resposta de sucesso, mas a mensagem nunca chega à sua caixa de entrada.",
    atmosphereLinks: "Links do Atmosphere",
    openProfilesInApp: (appName) => `Abrir os perfis no ${appName}`,
    openProfilesInAppDescription: (appName) =>
      `Quando ativo, uma @menção numa bio abre o perfil dessa pessoa no ${appName}. Quando não, ela abre no seu cliente preferido.`,
    atmosphereLinksSetting: "Mostrar os seus outros apps",
    atmosphereLinksSettingDescription:
      "Quando ativo, o seu perfil liga aos outros apps do Atmosphere onde você publica, lidos a partir do seu PDS. Quando não, não mostra nenhum.",
  },
  publicProfilePage: {
    messageEmptyError: "A mensagem não pode estar vazia.",
    recipientNotFoundTitle: "Erro",
    recipientNotFoundMessage: "Não é possível enviar a mensagem: DID do usuário não encontrado.",
    messageSentTitle: "Mensagem enviada!",
    messageSentBody: "Sua mensagem anônima está a caminho.",
    sendAnother: "Enviar outra",
    sendFailedTitle: "Falha ao enviar",
    noBlueskyAccountTitle: "Nenhuma conta do Bluesky encontrada",
    noBlueskyAccountBody: "não existe no Bluesky. Verifique o usuário e tente novamente.",
    notOnAppTitle: (appName: string) => `Não está no ${appName}`,
    notOnAppBodyPrefix:
      "tem uma conta do Bluesky, mas ainda não configurou sua caixa de entrada no ",
    notOnAppBodySuffix: ".",
    profileLoadFailed: "Não foi possível carregar as informações do perfil.",
    confirmSendTitle: "Confirmar mensagem anônima",
    confirmSendMessage:
      "Tem certeza de que deseja enviar esta mensagem anônima? Esta ação não pode ser desfeita.",
    sendMessage: "Enviar mensagem",
    handleResolveFailed: "Não foi possível resolver o usuário. Ele pode não existir.",
    sendMessageFailed: "Não foi possível enviar a mensagem. Tente novamente.",
  },
  askCard: {
    clearMessage: "Limpar mensagem",
  },
  profileCard: {
    viewOn: (client) => `Ver no ${client}`,
  },
  profileUrlBar: {
    shareFailedTitle: "Falha ao compartilhar",
    shareFailedMessage: "Não foi possível compartilhar o link.",
    copyProfileLinkAriaLabel: "Copiar link do perfil",
    shareProfileLinkAriaLabel: "Compartilhar link do perfil",
    atmosphereLinksLabel: "Também em",
    moreAtmosphereApps: (count) => `${count} outros apps`,
  },
  loginPage: {
    handleRequired: "O usuário é obrigatório",
    handleTooLong: "Usuário muito longo",
    oauthFailedMessage: "Falha ao fazer login. Tente novamente.",
    logInToPrefix: "Fazer login em ",
    subtitle: "Digite seu usuário do AT Protocol para continuar",
    atmosphereHandle: "Usuário do Atmosphere",
    handlePlaceholder: "ex. seunome.bsky.social",
    continueButton: "Continuar",
    disclaimerPrefix: "Você será direcionado ao Bluesky para se autenticar. ",
    disclaimerMiddle: " não tem acesso à sua senha. Verifique se você vê ",
    disclaimerSuffix: " na página de login.",
  },
  handleSuggestions: {
    ariaLabel: "Sugestões de usuário",
    noHandlesFound: "Nenhum usuário encontrado",
    startTyping: "Comece a digitar para ver sugestões de usuário",
  },
  e2eLoginPanel: {
    modeNotice: "Modo de teste E2E - não usar em produção",
    identifier: "Identificador",
    identifierPlaceholder: "usuario.pds.example",
    appPassword: "Senha de aplicativo",
    appPasswordPlaceholder: "xxxx-xxxx-xxxx-xxxx",
    signIn: "Entrar (E2E)",
  },
  oauthCallback: {
    missingToken: "Token de OAuth ausente na URL de retorno.",
    loggingIn: "Fazendo login…",
    completingAuth: "Concluindo sua autenticação do Bluesky",
    loginFailed: "Falha ao fazer login",
    tryAgain: "Tentar novamente",
    redirectNotice: "Você será redirecionado automaticamente quando o login for concluído.",
  },
  pushNotificationsCard: {
    description:
      "Receba uma notificação push quando uma mensagem chegar. Aceite o aviso do navegador para ativá-la; limpar os dados do site a desativa. Cobre todas as contas conectadas neste dispositivo.",
    serverUnavailable: "As notificações push não estão configuradas neste servidor.",
    browserUnsupported: "Este navegador não pode receber notificações push.",
    browserBlocked:
      "Bloqueadas nas configurações do seu navegador. Permita novamente as notificações para este site para ativá-las.",
    toastTitle: "Notificações push",
    title: "Notificações push",
  },
  shareButton: {
    linkCopiedTitle: "Copiado!",
    linkCopiedMessage: "Link copiado para a área de transferência.",
    copyFailedTitle: "Falha ao copiar",
    copyFailedMessage: "Falha ao copiar o link para a área de transferência.",
    sharingUnavailableTitle: "Compartilhamento indisponível",
    sharingUnavailableMessage: "O compartilhamento não é compatível com este navegador.",
    button: "Compartilhar",
  },
  questionRender: {
    renderLost: "Não foi possível gerar a imagem da pergunta. Tente enviar novamente.",
    renderUnreachable: "Não foi possível verificar a imagem da pergunta. Tente enviar novamente.",
  },
  notificationService: {
    serverUnavailable: "As notificações push não estão disponíveis neste servidor",
    browserUnsupported: "As notificações push não são compatíveis com este navegador",
    permissionDenied: "A permissão de notificação não foi concedida",
    subscriptionMissingEndpoint: "A assinatura push não retornou nenhum endpoint",
  },
  updateAvailableButton: {
    ariaLabel: "Atualização disponível — recarregue para aplicar",
    buttonLabel: "Atualizar",
    applyingAriaLabel: "Aplicando a atualização — a página será recarregada",
  },
  userMenu: {
    switchAccountErrorTitle: "Não foi possível trocar de conta",
    sessionExpiredTitle: "Sessão expirada",
    reauthenticating: (handle: string) => `Entrando novamente como @${handle}…`,
    userAvatarAltFallback: "Avatar do usuário",
    accountsLabel: "Contas",
    addAccount: "Adicionar conta",
    viewProfile: "Ver perfil",
    logOut: (handle: string | undefined) => `Sair @${handle}`,
  },
  home: {
    title: "Perguntas anônimas, respondidas no Bluesky.",
    subtitle:
      "Compartilhe um link, receba perguntas de qualquer pessoa e publique suas respostas direto no seu feed.",
    sellingPoints: {
      fastAndFree: {
        title: "Rápido e gratuito",
        body: "Sem downloads. Faça login com o Bluesky e compartilhe o link da sua caixa de entrada.",
      },
      spamProtection: {
        title: "Proteção contra spam, sem captchas",
        body: "Protegido pela detecção de bots do Anubis, sem quebra-cabeças para os visitantes.",
      },
      openSource: {
        title: "Código aberto",
        body: "Contribua com o projeto ou hospede sua própria instância.",
      },
    },
    questionsFeedback: "Perguntas? Comentários?",
    reachOutOnBluesky: "Entre em contato no Bluesky",
    submitAnIssueOnGitHub: "Envie um issue no GitHub",
    githubContactLabel: "GitHub - ",
    disclaimer:
      "Aviso: siga os termos de serviço do Bluesky. Este app não inclui nenhuma moderação.",
    privacyLink: "Privacidade",
    mascotCredit: "Ilustração da mascote por Angela Clifford",
    welcomeBackGreetingPrefix: "Que bom te ver de novo,",
    viewYourMessages: "Ver suas mensagens",
    copyProfileLink: "Copiar link do perfil",
    copyLinkButton: "Copiar link",
    getStarted: "Começar",
    shareTitle: (appName: string) => `Envie mensagens anônimas para mim no ${appName}!`,
  },
  settingsPage: {
    heading: "Configurações",
    accountOverview: "Visão geral da conta",
    updateFailedTitle: "Falha na atualização",
    pdsSync: "Sincronização com o PDS (removida)",
    messagesInInbox: "Mensagens na caixa de entrada",
    activeSince: "Ativo desde",
    pdsLabel: "PDS",
    defaultClient: "Cliente preferido",
    defaultClientDescription:
      "Qual cliente do Atmosphere abre as publicações e os perfis que você segue daqui.",
    openFeedOnBluesky: "Abrir feed no Bluesky",
    dailyNotifications: "Notificações diárias",
    viewBotOnBluesky: "Ver bot no Bluesky",
    followTheBotOnBluesky: "Seguir o bot no Bluesky",
    deleteMyData: "Excluir meus dados",
    deleteAccountTitle: "Excluir conta",
    deleteAccountMessage:
      "Tem certeza de que deseja excluir sua conta e todos os dados? Isso não pode ser desfeito.",
    pdsSyncDescription: (appName: string) =>
      `A sincronização com o PDS foi removida: as cópias que ela salvava no seu PDS do Bluesky eram públicas. O ${appName} agora guarda suas mensagens em um espaço privado da sua conta Bluesky, ou no próprio banco de dados se o servidor da sua conta ainda não puder hospedar um. As cópias que restarem no seu PDS serão apagadas na próxima vez que você abrir o ${appName}.`,
    feedTitle: (appName: string) => `Feed do ${appName}`,
    feedDescription: (appName: string) =>
      `Explore perguntas e respostas anônimas publicadas por todos no ${appName} ao redor do mundo. Este feed pode conter conteúdo destinado a adultos. Veja por sua conta e risco.`,
    dailyNotificationsDescription: (appName: string) =>
      `Siga o bot de notificações do ${appName} no Bluesky para receber um alerta diário quando você tiver novas mensagens na sua caixa de entrada.`,
    deleteMyDataDescription: (appName: string) =>
      `Remova permanentemente todos os seus dados dos servidores do ${appName} e do PDS do Bluesky. Isso também desativa sua caixa de entrada, então você deixará de receber mensagens. Você sempre pode fazer login novamente para se registrar automaticamente.`,
  },
  errors: {
    codes: {
      NOT_AUTHENTICATED: "Você não está conectado. Faça login e tente novamente.",
      SESSION_EXPIRED: "Sua sessão expirou. Faça login novamente.",
      ACCOUNT_SESSION_EXPIRED: "A sessão dessa conta expirou. Faça login novamente.",
      AGENT_INIT_FAILED: "Não conseguimos verificar sua sessão. Faça login novamente.",
      INVALID_HANDLE: "Isso não parece ser um usuário válido do Bluesky.",
      INVALID_DID: "Esse identificador de conta não é válido.",
      DID_REQUIRED: "Um identificador de conta é obrigatório.",
      RECIPIENT_DID_REQUIRED: "Um destinatário é obrigatório.",
      MESSAGE_TID_REQUIRED: "Um identificador de mensagem é obrigatório.",
      HANDLE_NOT_FOUND: "Não conseguimos encontrar esse usuário.",
      USER_NOT_FOUND: "Não conseguimos encontrar esse usuário.",
      PROFILE_NOT_FOUND: "Não conseguimos encontrar esse perfil.",
      MISSING_OAUTH_TOKEN: "Seu link de login está sem um token obrigatório.",
      INVALID_OAUTH_TOKEN: "Seu link de login expirou ou é inválido.",
      SERVER_MISCONFIGURED: "O servidor está mal configurado. Tente novamente mais tarde.",
      LOGOUT_FAILED: "Não conseguimos desconectar você. Tente novamente.",
      ACCOUNT_SWITCH_FAILED: "Não conseguimos trocar de conta. Tente novamente.",
      EXAMPLE_MESSAGES_FAILED: "Não conseguimos adicionar mensagens de exemplo. Tente novamente.",
      MESSAGES_FETCH_FAILED: "Não conseguimos carregar suas mensagens. Tente novamente.",
      PDS_SYNC_FAILED: "Não conseguimos sincronizar suas mensagens. Tente novamente.",
      PROFILE_FETCH_FAILED: "Não conseguimos carregar esse perfil. Tente novamente.",
      USER_EXISTENCE_CHECK_FAILED: "Não conseguimos verificar esse usuário agora.",
      FRIENDS_FETCH_FAILED: "Não conseguimos carregar seus amigos. Tente novamente.",
      BOT_FOLLOW_CHECK_FAILED: "Não conseguimos verificar se você segue o bot.",
      PDS_RESOLVE_FAILED: "Não conseguimos resolver o servidor desse usuário.",
      HANDLE_SEARCH_FAILED: "Não conseguimos buscar usuários agora.",
      HANDLE_RESOLVE_FAILED: "Não conseguimos resolver esse usuário.",
      SETTINGS_FETCH_FAILED: "Não conseguimos carregar suas configurações. Tente novamente.",
      SETTINGS_UPDATE_FAILED: "Não conseguimos salvar suas configurações. Tente novamente.",
      STATS_FETCH_FAILED: "Não conseguimos carregar suas estatísticas. Tente novamente.",
      PUSH_NOT_CONFIGURED: "As notificações push não estão disponíveis neste servidor.",
      PUSH_SUBSCRIBE_FAILED: "Não conseguimos ativar as notificações push. Tente novamente.",
      PUSH_UNSUBSCRIBE_FAILED: "Não conseguimos desativar as notificações push. Tente novamente.",
      INBOX_CLOSED:
        "Esta caixa de entrada está fechada e não está aceitando novas mensagens no momento.",
      MESSAGE_SEND_FAILED: "Não conseguimos enviar sua mensagem. Tente novamente.",
      MESSAGE_NOT_FOUND: "Não encontramos essa mensagem.",
      MESSAGE_DELETE_FAILED: "Não conseguimos excluir essa mensagem. Tente novamente.",
      RESPONSES_FETCH_FAILED: "Não conseguimos carregar suas respostas. Tente novamente.",
      RESPONSE_REMOVE_FAILED: "Não conseguimos remover essa resposta. Tente novamente.",
      RESPONSE_PIN_FAILED: "Não conseguimos alterar a fixação. Tente novamente.",
      BLUESKY_POST_FAILED: "Não conseguimos publicar sua resposta no Bluesky. Tente novamente.",
      ACCOUNT_DELETE_FAILED: "Não conseguimos excluir os dados da sua conta. Tente novamente.",
      RENDER_QUESTION_NOT_IN_INBOX: "Essa pergunta não está mais na sua caixa de entrada.",
      RENDER_START_FAILED: "Não conseguimos gerar a imagem. Tente novamente.",
      LOGIN_INIT_FAILED: "Não conseguimos iniciar o login. Tente novamente.",
      E2E_LOGIN_UNAVAILABLE: "O login de teste não está disponível aqui.",
      E2E_LOGIN_NO_DID: "Falha ao fazer login. Tente novamente.",
    },
    generic: "Algo deu errado. Tente novamente.",
  },
  notFoundPage: {
    title: "404 — não encontrado",
    message:
      "Essa página não existe. O link pode estar desatualizado ou o usuário pode ter mudado.",
    goHome: "Ir para o início",
    yourMessages: "Suas mensagens",
  },
  privacyPage: {
    title: "Privacidade",
    updated: "Atualizado em 31 de dezembro de 2026",
    intro: (appName: string) =>
      `O ${appName} não tem anúncios, análises nem rastreamento, e não vende nem compartilha seus dados.`,
    signingIn: {
      heading: "Entrar",
      body: (appName: string) =>
        `Você entra pelo servidor da sua conta Bluesky, então o ${appName} nunca vê sua senha. Um cookie mantém você conectado até sair, e outro direciona você ao nosso servidor nos EUA ou na UE que estiver mais perto do servidor da sua conta. O ${appName} guarda o identificador da sua conta e suas configurações.`,
    },
    asking: {
      heading: "Enviar uma pergunta",
      body: (appName: string) =>
        `Enviar uma pergunta não exige conta. O ${appName} guarda a pergunta e para quem ela é, e nada sobre quem a enviou. Seu endereço IP é usado para barrar bots e limitar quantas perguntas uma pessoa pode enviar, e não fica guardado com a sua pergunta. O Anubis, a verificação contra bots, define um cookie quando seu navegador passa por ela.`,
    },
    inbox: {
      heading: "Sua caixa de entrada",
      body: (appName: string) =>
        `As perguntas ficam no banco de dados do ${appName} até você apagá-las. Se o servidor da sua conta suportar espaços, elas também ficam em um espaço privado da sua conta Bluesky, junto com as que você respondeu e as suas respostas.`,
    },
    notifications: {
      heading: "Notificações",
      body: (appName: string) =>
        `As notificações push guardam o endereço push do seu navegador para que o ${appName} alcance este dispositivo, até você desativá-las. Seguir o bot do ${appName} para os avisos diários é um follow comum e público no Bluesky.`,
    },
    deleting: {
      heading: "Apagar",
      body: (appName: string) =>
        `Apagar uma pergunta a remove da sua caixa de entrada em todos os lugares onde o ${appName} a guardou. Se você a respondeu, a cópia em Respostas fica até você removê-la lá. "Apagar meus dados", nas Configurações, remove suas perguntas, suas configurações e as cópias na sua conta Bluesky. Respostas que você postou continuam no Bluesky até você apagá-las lá.`,
    },
    bluesky: {
      heading: "Bluesky",
      body: "As respostas são publicadas na sua conta Bluesky e na rede, onde são públicas. Perfis, avatares e posts são carregados dos serviços do Bluesky.",
      policyLink: "A política de privacidade do Bluesky cobre esses dados.",
    },
    questions: {
      heading: "Dúvidas?",
      askOnBluesky: "Fale com a gente no Bluesky em",
      orOpenAnIssue: "ou abra uma issue no",
      githubLink: "GitHub",
      changes: "Se esta página mudar, a data acima também muda.",
    },
  },
} satisfies Messages;

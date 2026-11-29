/**
 * Fonte legível dos checklists iniciais (CHECKLISTS_AC.md, CHECKLISTS_DC_SPLIT.md, POP_ECO_001_REDE_OCPP.md).
 * Entram no banco como versão 1 em RASCUNHO: só valem depois de aprovados por quem tem checklist.approve.
 * Valores elétricos, torques e limites NÃO estão aqui: medições ficam com limites PENDENTE (sem avaliação automática)
 * até a extração dos manuais e aprovação técnica (D-06).
 * Gerar o seed: node scripts/build-checklist-seed.mjs
 */

const PENDENTE = { min: null, max: null, source: 'PENDENTE' };
const CLIENTE = ['cliente', 'tecnico'];
const TECNICO = ['tecnico'];
const ESPECIALISTA = ['tecnico_especializado'];

/** Item com regras explícitas; sem regra que case, o motor aplica o padrão seguro (profissional/encaminhar). */
function item(code, title, o) {
  return {
    code,
    title,
    objective: o.objetivo ?? title,
    instruction_by_audience: { cliente: o.cliente ?? null, tecnico: o.tecnico ?? null },
    authorized_executor: o.executores ?? CLIENTE,
    instruments: o.instrumentos ?? [],
    preconditions: o.precondicoes ?? [],
    required_evidence: (o.evidencias ?? []).map((type) => ({ type, min: 1 })),
    measurement: o.medicao ?? null,
    doc_ref: { document_version_id: null, page: null, note: o.referencia ?? null },
    expected_result: o.esperado ?? null,
    advance_rules: o.regras ?? [],
  };
}
const goto = (when, alvo, reason) => ({
  when,
  action: 'goto',
  goto: alvo,
  ...(reason ? { reason } : {}),
});
const risco = { when: { risk: true }, action: 'escalate_critical' };
const fim = (when, outcome, resolution) => ({ when, action: 'complete', outcome, resolution });
const encaminhar = (when, reason) => ({ when, action: 'escalate', reason });
const evidencia = (when, evidence, reason) => ({
  when,
  action: 'request_evidence',
  evidence,
  reason,
});

const identificacao = (code, proximo) =>
  item(code, 'Identificação', {
    objetivo: 'Confirmar família, modelo, potência e série antes de orientar',
    cliente: 'Envie uma foto da etiqueta do equipamento, de perto, com boa luz e sem reflexo.',
    tecnico:
      'Conferir etiqueta, série e firmware com o cadastro; Split: vincular gabinete e dispenser.',
    evidencias: ['etiqueta'],
    esperado: 'Modelo e série legíveis e compatíveis com o cadastro',
    regras: [
      goto({ result: 'aprovado' }, proximo),
      evidencia(
        { result: 'evidencia_insuficiente' },
        'etiqueta',
        'Etiqueta ilegível: nova foto de perto, com luz e sem reflexo',
      ),
      goto({ result: 'nao_aplicavel' }, proximo),
    ],
  });

const inspecao = (code, proximo, dc = false) =>
  item(code, 'Inspeção externa', {
    objetivo: 'Verificar sinais visíveis de dano, aquecimento ou risco sem abrir o equipamento',
    cliente: dc
      ? 'Envie fotos da tela, dos cabos e conectores e das aberturas de ventilação. Não abra nem mova o equipamento.'
      : 'Envie uma foto geral do carregador, do cabo e do conector, e do LED ou display. Não abra o equipamento.',
    evidencias: dc
      ? ['display_led', 'cabo_conector', 'entorno_ventilacao']
      : ['foto_geral', 'cabo_conector', 'display_led'],
    esperado: 'Sem dano perigoso visível',
    regras: [
      risco,
      {
        when: { result: 'reprovado' },
        action: 'escalate_critical',
        reason: 'Dano perigoso visível',
      },
      goto({ result: 'aprovado' }, proximo),
    ],
  });

const tecnicoItem = (code, title, objetivo, proximo, extra = {}) =>
  item(code, title, {
    objetivo,
    executores: extra.executores ?? TECNICO,
    tecnico:
      extra.tecnico ??
      `${objetivo}. Seguir o procedimento aprovado do modelo; registrar valores, instrumento e evidências.`,
    instrumentos: extra.instrumentos ?? [],
    evidencias: extra.evidencias ?? ['medicao'],
    medicao: extra.medicao ?? null,
    esperado:
      extra.esperado ??
      'Conforme manual do modelo e projeto (critério pendente de aprovação técnica)',
    regras: [
      risco,
      ...(proximo ? [goto({ result: ['aprovado', 'nao_aplicavel'] }, proximo)] : []),
      ...(extra.regras ?? []),
    ],
  });

const validacaoFinal = (code) =>
  item(code, 'Validação final', {
    objetivo: 'Confirmar o funcionamento e documentar o resultado',
    cliente: 'Faça uma recarga normal e me conte se iniciou e terminou como esperado.',
    esperado: 'Funcionamento confirmado e documentado',
    regras: [
      fim({ result: 'aprovado' }, 'resolvido', 'Funcionamento confirmado'),
      encaminhar({ result: 'reprovado' }, 'Falha persiste após o checklist'),
    ],
  });

// ---------------------------------------------------------------------------
// POP-ECO-001 — rede e OCPP (árvore de decisão do POP)
// ---------------------------------------------------------------------------
const pop = {
  start: 'P0',
  parameters: {
    power_off_seconds: {
      value: 30,
      unit: 's',
      status: 'proposta operacional, não especificação oficial',
    },
    post_boot_wait_seconds: { value: 90, unit: 's', status: 'proposta, a validar (faixa 60–120)' },
    max_dhcp_attempts: { value: 2, unit: 'tentativas', status: 'proposta' },
  },
  items: [
    item('P0', 'Contexto e segurança', {
      objetivo: 'Identificar tipo de falha e conexão, e confirmar que é seguro continuar',
      cliente:
        'Qual a conexão do carregador (Wi-Fi, cabo de rede ou 4G)? Ele funcionava antes e parou, ou nunca conectou? Mudou algo recentemente (roteador, senha, app)? Pode enviar um print do app sem senhas visíveis?',
      tecnico:
        'Coletar AC/DC, modelo, série, firmware, app, conexão, plataforma, primeira instalação ou falha após operação, alteração recente. Diferenciar sem internet, falha OCPP, DHCP que não persiste e desconexão intermitente.',
      evidencias: ['tela_app'],
      esperado: 'Contexto registrado e situação segura',
      regras: [risco, goto({ result: ['aprovado', 'nao_aplicavel'] }, 'P1')],
    }),
    item('P1', 'Configurações básicas', {
      objetivo: 'Conferir rede e parâmetros OCPP sem expor credenciais',
      cliente:
        'No app, confira o nome da rede (SSID) e, se precisar, digite a senha do Wi-Fi você mesmo no app — nunca envie senhas por aqui. Se for cabo, veja se a luz da porta de rede acende, sem abrir o equipamento.',
      tecnico:
        'Wi-Fi: SSID, sinal, 2,4 GHz se exigido. Ethernet: cabo, porta, link. 4G: cobertura, SIM, APN. OCPP: modo, WS/WSS, domínio, porta, caminho, ID e autenticação conforme a plataforma. AC (Hardhitter Home): My Devices → Bluetooth → Device Settings → Parameter Settings. Validar modelo e firmware antes de alterar.',
      evidencias: ['parametros_rede'],
      esperado: 'Configuração corrigida e equipamento online',
      regras: [goto({ result: 'aprovado' }, 'PV'), goto({ result: 'reprovado' }, 'P2')],
    }),
    item('P2', 'Configuração automática (DHCP/Auto)', {
      objetivo: 'Obter IP, máscara, gateway e DNS automaticamente e confirmar que persistem',
      cliente:
        'No app, coloque a rede em modo automático (DHCP/Auto) e salve. Me diga se aparecem IP, gateway e DNS, ou se aparece "Failed" ou volta para "Manual".',
      tecnico:
        'DHCP/Auto → salvar → verificar IP, máscara, gateway, DNS → confirmar persistência. Failed ou retorno a Manual Setting: registrar e não repetir além de max_dhcp_attempts.',
      evidencias: ['parametros_rede'],
      esperado: 'Parâmetros recebidos e mantidos após salvar',
      regras: [
        goto({ result: 'aprovado' }, 'P3'),
        goto(
          { result: 'reprovado', facts: { dhcp: 'failed' } },
          'P4',
          'DHCP/Auto falhou ou voltou para Manual',
        ),
        goto(
          { result: 'reprovado', attempts_gte_param: 'max_dhcp_attempts' },
          'P4',
          'Tentativas de DHCP esgotadas',
        ),
        goto({ result: 'reprovado' }, 'P2'),
      ],
    }),
    item('P3', 'Reinício seguro e espera', {
      objetivo: 'Reiniciar com segurança e só verificar depois do boot completo',
      cliente:
        'Encerre qualquer recarga. Desligue o carregador pelo disjuntor do quadro (sem usar o botão de emergência), espere 30 segundos e ligue de novo. Me avise assim que religar; depois esperamos cerca de 1 minuto e meio antes de conferir se ficou online.',
      tecnico:
        'Procedimento seguro do modelo; nunca usar botão de emergência como reset. Desligado por power_off_seconds; após boot, aguardar post_boot_wait_seconds. Verificar online, BootNotification aceita e Heartbeat (diretamente só com integração CSMS autorizada).',
      precondicoes: [
        {
          type: 'wait_after_fact',
          fact: 'reiniciado_em',
          param: 'post_boot_wait_seconds',
          for_results: ['aprovado', 'reprovado'],
        },
      ],
      evidencias: ['status_ocpp'],
      esperado: 'Online na plataforma após a espera',
      regras: [
        goto({ result: 'aprovado' }, 'PV'),
        goto({ result: 'reprovado', item_result: { P6: '*' } }, 'P7'),
        goto({ result: 'reprovado', item_result: { P5: '*' } }, 'P6'),
        goto({ result: 'reprovado' }, 'P4'),
      ],
    }),
    item('P4', 'Teste com notebook', {
      objetivo: 'Separar problema de infraestrutura de problema do carregador',
      executores: ['cliente', 'ti', 'tecnico'],
      cliente:
        'Se tiver um notebook com Windows: conecte na mesma rede (mesmo Wi-Fi perto do carregador, ou o mesmo cabo, se for seguro e acessível). Aperte Windows + R, digite cmd e Enter. Vou pedir um comando por vez; o primeiro é: ipconfig /all — envie um print do resultado.',
      tecnico:
        'ipconfig /all; ping GATEWAY; ping 8.8.8.8; nslookup google.com; nslookup DOMINIO_OCPP; arp -a; Test-NetConnection DOMINIO_OCPP -Port PORTA. Ping bloqueado ≠ sem internet; TCP OK ≠ OCPP OK.',
      evidencias: ['parametros_rede'],
      esperado: 'Notebook navega e resolve nomes na mesma rede',
      regras: [
        goto({ result: 'aprovado' }, 'P5'),
        encaminhar(
          { result: 'reprovado' },
          'Notebook também sem internet: infraestrutura, roteador ou provedor',
        ),
      ],
    }),
    item('P5', 'IP manual e DNS', {
      objetivo:
        'Configurar IP manual válido quando a rede funciona e o carregador não obtém parâmetros',
      executores: ['cliente', 'ti', 'tecnico'],
      cliente:
        'Com o responsável pela rede, use um IP livre ou reservado na mesma faixa, a máscara e o gateway do notebook. Para o DNS, a primeira tentativa é usar o próprio endereço do gateway (roteador). Salve e confirme que os valores ficaram gravados.',
      tecnico:
        'IP livre/reservado confirmado pelo administrador; não copiar IP do notebook/gateway. Experiência prática prioritária: DNS = gateway padrão quando Auto/DNS anterior falhou e o gateway resolve nomes (não é regra universal). DNS público só se permitido. Exemplo ilustrativo, nunca copiar: 192.168.1.150 / 255.255.255.0 / gw 192.168.1.1 / DNS 192.168.1.1. Depois: P3.',
      evidencias: ['parametros_rede'],
      esperado: 'Parâmetros manuais salvos e persistentes; validar após reinício (P3)',
      regras: [
        goto({ result: 'aprovado' }, 'P3', 'Validar após reinício'),
        goto({ result: 'reprovado' }, 'P6'),
      ],
    }),
    item('P6', 'Infraestrutura física e rede alternativa', {
      objetivo: 'Testar cabo, porta ou rede alternativa autorizada',
      executores: ['cliente', 'tecnico', 'ti'],
      cliente:
        'Se for Wi-Fi: teste com outra rede autorizada (por exemplo, o roteador do celular em 2,4 GHz). Cabo e equipamentos pesados: só com técnico, sem mover o carregador.',
      tecnico:
        'Outro cabo conhecido, cabo curto junto ao switch, outra porta, hub/switch autorizado; crimpagem, percurso, separação de condutores de potência. Wi-Fi: hotspot, 2,4 GHz, isolamento de clientes, filtro MAC. 4G: cobertura/APN.',
      esperado: 'Online em infraestrutura alternativa (evidência, não prova isolada)',
      regras: [
        encaminhar(
          { result: 'aprovado' },
          'Online em outra infraestrutura: investigar a infraestrutura original',
        ),
        goto({ result: 'reprovado' }, 'P7'),
      ],
    }),
    item('P7', 'MAC e plataforma OCPP', {
      objetivo: 'Conferir MAC e cadastro/autenticação na plataforma',
      executores: ['ti', 'tecnico'],
      tecnico:
        'MAC anômalo: comparar interface e DHCP; nunca inventar ou clonar MAC. Internet OK e OCPP offline: URL e ID único, cadastro, autenticação, porta, DNS, WS/WSS, TLS, firmware, logs. Nunca dois carregadores com o mesmo ID.',
      evidencias: ['status_ocpp', 'logs'],
      esperado: 'Cadastro e conexão OCPP corretos',
      regras: [
        goto({ result: 'aprovado' }, 'P3', 'Validar após reinício'),
        goto({ result: 'reprovado' }, 'P8'),
      ],
    }),
    item('P8', 'Firmware, reset e encaminhamento', {
      objetivo: 'Último recurso autorizado e encaminhamento com relatório',
      executores: ['tecnico'],
      tecnico:
        'Problemas conhecidos de app/firmware. Reset de fábrica só autorizado, com backup de parâmetros e logs. Persistindo: relatório e encaminhamento ao responsável (meta: mesmo dia útil).',
      evidencias: ['logs'],
      regras: [
        fim({ result: 'aprovado' }, 'resolvido', 'Resolvido após firmware/configuração autorizada'),
        encaminhar({ result: 'reprovado' }, 'Persistiu após P8: encaminhar ao responsável técnico'),
      ],
    }),
    item('PV', 'Validar estabilidade', {
      objetivo: 'Confirmar que ficou online de forma estável',
      cliente:
        'Confira em alguns minutos se continua online no app ou na plataforma e se uma recarga inicia normalmente.',
      tecnico:
        'Online estável, Heartbeat regular (intervalo informativo, não critério) e recarga iniciando.',
      evidencias: ['status_ocpp'],
      esperado: 'Online estável',
      regras: [
        fim({ result: 'aprovado' }, 'resolvido', 'Online e estável'),
        goto({ result: 'reprovado' }, 'P4', 'Instável após correção'),
      ],
    }),
  ],
};

// ---------------------------------------------------------------------------
// AC (CHECKLISTS_AC.md §2–3)
// ---------------------------------------------------------------------------
const acCompleto = {
  items: [
    identificacao('AC-01', 'AC-02'),
    inspecao('AC-02', 'AC-03'),
    item('AC-03', 'Contexto do veículo', {
      cliente:
        'Qual a marca, o modelo e o ano do veículo? A recarga está agendada no carro ou no app? Usa cartão/app para autorizar?',
      evidencias: ['tela_veiculo'],
      regras: [goto({ result: ['aprovado', 'nao_aplicavel'] }, 'AC-04')],
    }),
    item('AC-04', 'Configuração', {
      objetivo: 'Conferir modo de recarga e corrente configurada',
      cliente:
        'Envie um print da tela de configuração no app (modo de recarga e corrente), sem senhas visíveis. Não aumente a corrente acima do que foi instalado.',
      evidencias: ['tela_app'],
      regras: [
        goto({ result: ['aprovado', 'nao_aplicavel'] }, 'AC-05'),
        goto({ result: 'reprovado' }, 'AC-05'),
      ],
    }),
    item('AC-05', 'Internet e OCPP', {
      objetivo: 'Verificar conexão com a plataforma quando o uso depende dela',
      executores: ['cliente', 'ti', 'tecnico'],
      cliente: 'O carregador aparece online no app ou na plataforma?',
      regras: [
        goto({ result: ['aprovado', 'nao_aplicavel'] }, 'AC-06'),
        { when: { result: 'reprovado' }, action: 'start_checklist', checklist: 'POP-ECO-001' },
      ],
    }),
    item('AC-06', 'Teste de recarga', {
      cliente:
        'Tente uma recarga normal. Se for seguro, grave um vídeo curto do LED e do display durante a tentativa.',
      evidencias: ['video_ocorrencia'],
      regras: [goto({ result: 'aprovado' }, 'AC-12'), goto({ result: 'reprovado' }, 'AC-07')],
    }),
    tecnicoItem(
      'AC-07',
      'Alimentação e proteções',
      'Tensão, configuração, disjuntor, DR, DPS e condutores conforme manual e projeto',
      'AC-08',
      {
        medicao: { quantity: 'tensao_fase_neutro', unit: 'V', limits: PENDENTE },
        instrumentos: ['multímetro'],
      },
    ),
    tecnicoItem(
      'AC-08',
      'PE e conexões',
      'Continuidade, aterramento e conexões conforme procedimento aprovado',
      'AC-09',
    ),
    tecnicoItem(
      'AC-09',
      'Funcionamento sob carga',
      'Corrente por fase, tensão, queda de tensão, potência e estabilidade',
      'AC-10',
      {
        medicao: { quantity: 'corrente_fase', unit: 'A', limits: PENDENTE },
        instrumentos: ['alicate amperímetro'],
      },
    ),
    tecnicoItem(
      'AC-10',
      'CP/PP e contatora',
      'Analisador compatível, registros e critérios específicos',
      'AC-11',
      { executores: ESPECIALISTA },
    ),
    tecnicoItem(
      'AC-11',
      'Segurança e isolamento',
      'Ensaios autorizados; não aplicar megômetro indiscriminadamente em eletrônica',
      'AC-12',
      {
        executores: ESPECIALISTA,
      },
    ),
    validacaoFinal('AC-12'),
  ],
};

const acNaoLiga = {
  items: [
    identificacao('AC-01', 'AC-02'),
    item('AC-02', 'Display e LEDs', {
      cliente: 'Algum LED ou o display acende? Envie uma foto.',
      evidencias: ['display_led'],
      regras: [risco, goto({ result: ['aprovado', 'reprovado'] }, 'AC-03')],
    }),
    item('AC-03', 'Histórico recente', {
      cliente:
        'Faltou energia, houve obra, chuva forte ou o disjuntor desarmou antes de parar de ligar?',
      regras: [risco, goto({ result: ['aprovado', 'reprovado', 'nao_aplicavel'] }, 'AC-04')],
    }),
    item('AC-04', 'Quadro (somente externo)', {
      cliente:
        'Sem abrir o quadro: o disjuntor do carregador está ligado? Envie uma foto do quadro fechado.',
      evidencias: ['quadro_fechado'],
      regras: [
        risco,
        goto({ result: 'aprovado' }, 'AC-06'),
        goto({ result: 'reprovado' }, 'AC-05'),
      ],
    }),
    tecnicoItem(
      'AC-05',
      'Alimentação, proteções e fontes',
      'Análise técnica de alimentação, proteções e fontes',
      'AC-06',
      {
        medicao: { quantity: 'tensao_fase_neutro', unit: 'V', limits: PENDENTE },
      },
    ),
    validacaoFinal('AC-06'),
  ],
};

const acPotencia = {
  items: [
    identificacao('AC-01', 'AC-02'),
    item('AC-02', 'Veículo e estado de carga', {
      cliente:
        'Qual o veículo e a porcentagem da bateria quando a potência ficou baixa? Envie um print da tela do carro ou do app.',
      evidencias: ['tela_veiculo'],
      regras: [goto({ result: ['aprovado', 'nao_aplicavel'] }, 'AC-03')],
    }),
    item('AC-03', 'Limitação configurada', {
      objetivo: 'Verificar corrente configurada, DLM e compartilhamento',
      cliente: 'Envie um print da corrente configurada no app. Não aumente acima do instalado.',
      evidencias: ['tela_app'],
      regras: [goto({ result: 'aprovado' }, 'AC-05'), goto({ result: 'reprovado' }, 'AC-04')],
    }),
    tecnicoItem(
      'AC-04',
      'Alimentação e temperatura',
      'Tensão, queda de tensão, temperatura e alimentação',
      'AC-05',
      {
        medicao: { quantity: 'tensao_fase_neutro', unit: 'V', limits: PENDENTE },
      },
    ),
    validacaoFinal('AC-05'),
  ],
};

const acInterrompe = {
  items: [
    identificacao('AC-01', 'AC-02'),
    item('AC-02', 'Quando interrompe', {
      cliente:
        'Depois de quanto tempo a recarga para, e aparece algum erro no app, no carro ou no LED?',
      evidencias: ['display_led'],
      regras: [risco, goto({ result: ['aprovado', 'reprovado'] }, 'AC-03')],
    }),
    item('AC-03', 'Veículo e temperatura', {
      cliente:
        'Acontece com outro veículo compatível? O carregador fica muito quente ao toque externo?',
      regras: [
        risco,
        goto({ result: 'aprovado' }, 'AC-05'),
        goto({ result: 'reprovado' }, 'AC-04'),
      ],
    }),
    tecnicoItem(
      'AC-04',
      'Logs, alimentação e proteções',
      'Logs, alimentação e proteções',
      'AC-05',
      { evidencias: ['logs'] },
    ),
    validacaoFinal('AC-05'),
  ],
};

const acDr = {
  items: [
    item('AC-01', 'Suspender uso', {
      objetivo: 'Interromper o uso até a avaliação profissional; não repetir religamentos',
      cliente:
        'Deixe o disjuntor desligado e não religue de novo até o técnico avaliar. Quantas vezes desarmou e em que momento?',
      regras: [risco, goto({ result: ['aprovado', 'nao_aplicavel'] }, 'AC-02')],
    }),
    item('AC-02', 'Histórico', {
      cliente:
        'Envie uma foto do quadro fechado e me diga se houve chuva, obra ou outro equipamento ligado junto.',
      evidencias: ['quadro_fechado'],
      regras: [
        risco,
        goto({ result: ['aprovado', 'reprovado', 'nao_aplicavel'], actor_kind: 'human' }, 'AC-03'),
        {
          when: { result: ['aprovado', 'reprovado', 'nao_aplicavel'] },
          action: 'offer_professional',
          reason: 'Avaliação profissional obrigatória',
        },
      ],
    }),
    tecnicoItem(
      'AC-03',
      'Avaliação profissional',
      'Isolamento, DR, DPS, condutores e aterramento conforme procedimento aprovado',
      null,
      {
        executores: ESPECIALISTA,
        regras: [
          fim({ result: 'aprovado' }, 'resolvido', 'Corrigido por profissional'),
          encaminhar({ result: 'reprovado' }, 'Defeito confirmado: encaminhar'),
        ],
      },
    ),
  ],
};

// ---------------------------------------------------------------------------
// DC e Split (CHECKLISTS_DC_SPLIT.md) — operador nunca abre gabinete nem move equipamento
// ---------------------------------------------------------------------------
const operador = (code, title, cliente, evidencias, proximo, extra = []) =>
  item(code, title, {
    executores: ['cliente', 'tecnico'],
    cliente,
    evidencias,
    regras: [
      risco,
      ...extra,
      goto({ result: ['aprovado', 'reprovado', 'nao_aplicavel'] }, proximo),
    ],
  });

const dcBase = (alvoAposOperador) => [
  identificacao('DC-01', 'DC-02'),
  inspecao('DC-02', 'DC-03', true),
  operador(
    'DC-03',
    'Alarmes e sessões',
    'Qual o código de alarme, data e hora, e qual conector? Envie uma foto da tela de alarmes.',
    ['display_led'],
    'DC-04',
  ),
  operador(
    'DC-04',
    'Autorização e veículo',
    'Como a recarga é autorizada (cartão, app)? Qual o veículo, a % de bateria e a potência exibida?',
    ['tela_veiculo'],
    alvoAposOperador,
  ),
];
const DC_TECNICO = {
  'DC-05': [
    'Alimentação CA',
    'Tensões entre fases, correntes, qualidade de energia e proteções conforme projeto',
    { medicao: { quantity: 'tensao_fase_fase', unit: 'V', limits: PENDENTE } },
  ],
  'DC-06': [
    'Aterramento e infraestrutura',
    'PE, condutores, conexões, ventilação e instalação',
    {},
  ],
  'DC-07': [
    'Potência e BMS',
    'Logs de tensão/corrente solicitadas × entregues, limites, compartilhamento e DLM',
    { evidencias: ['logs'] },
  ],
  'DC-08': [
    'Comunicação',
    'Rede/OCPP, DTU/TIU, CAN/PLC/CCS2 e registros do fabricante',
    { evidencias: ['logs'] },
  ],
  'DC-09': [
    'Módulos e fontes',
    'Diagnóstico autorizado de módulos, fontes e alarmes',
    { executores: ESPECIALISTA },
  ],
  'DC-10': ['Refrigeração', 'Temperaturas, ventiladores e filtros', {}],
  'DC-11': [
    'Proteções internas',
    'IMD, contatores, pré-carga e intertravamentos segundo procedimento validado',
    { executores: ESPECIALISTA },
  ],
};
const dcFinal = tecnicoItem(
  'DC-12',
  'Teste final sob carga',
  'Potência, duração, estabilidade e temperatura, sem contornar proteções',
  null,
  {
    executores: ESPECIALISTA,
    regras: [
      fim({ result: 'aprovado' }, 'resolvido', 'Teste final aprovado'),
      encaminhar({ result: 'reprovado' }, 'Falha no teste final'),
    ],
  },
);
/** Sequência técnica após os itens do operador; sempre termina no teste final DC-12. */
const dc = (...codes) => {
  const seq = [...codes, 'DC-12'];
  const tecnicos = codes.map((c, i) => {
    const [title, objetivo, extra] = DC_TECNICO[c];
    return tecnicoItem(c, title, objetivo, seq[i + 1], extra);
  });
  return { items: [...dcBase(seq[0]), ...tecnicos, dcFinal] };
};

export const CHECKLISTS = [
  {
    code: 'POP-ECO-001',
    name: 'Diagnóstico de internet e comunicação OCPP',
    family: ['ac', 'dc'],
    symptoms: ['offline', 'ocpp', 'internet'],
    def: pop,
  },
  {
    code: 'ECO-AC-NAO-INICIA',
    name: 'AC — não inicia recarga',
    family: ['ac'],
    symptoms: ['nao_inicia'],
    def: acCompleto,
  },
  {
    code: 'ECO-AC-NAO-LIGA',
    name: 'AC — não liga',
    family: ['ac'],
    symptoms: ['nao_liga'],
    def: acNaoLiga,
  },
  {
    code: 'ECO-AC-POTENCIA',
    name: 'AC — potência reduzida',
    family: ['ac'],
    symptoms: ['potencia_reduzida'],
    def: acPotencia,
  },
  {
    code: 'ECO-AC-INTERROMPE',
    name: 'AC — interrompe a recarga',
    family: ['ac'],
    symptoms: ['interrompe'],
    def: acInterrompe,
  },
  {
    code: 'ECO-AC-DR-DESARMA',
    name: 'AC — DR ou disjuntor desarma',
    family: ['ac'],
    symptoms: ['dr_desarma'],
    def: acDr,
  },
  {
    code: 'ECO-DC-NAO-LIGA',
    name: 'DC — não liga',
    family: ['dc', 'split'],
    symptoms: ['nao_liga'],
    def: dc('DC-05', 'DC-06', 'DC-09'),
  },
  {
    code: 'ECO-DC-NAO-INICIA',
    name: 'DC — não inicia recarga',
    family: ['dc', 'split'],
    symptoms: ['nao_inicia'],
    def: dc('DC-08', 'DC-11'),
  },
  {
    code: 'ECO-DC-POTENCIA',
    name: 'DC — potência reduzida',
    family: ['dc', 'split'],
    symptoms: ['potencia_reduzida'],
    def: dc('DC-07', 'DC-10', 'DC-09'),
  },
  {
    code: 'ECO-DC-INTERROMPE',
    name: 'DC — interrompe a recarga',
    family: ['dc', 'split'],
    symptoms: ['interrompe'],
    def: dc('DC-07', 'DC-10'),
  },
  {
    code: 'ECO-DC-ALARME',
    name: 'DC — alarme ativo',
    family: ['dc', 'split'],
    symptoms: ['alarme'],
    def: dc('DC-05', 'DC-06', 'DC-07', 'DC-08', 'DC-09', 'DC-10', 'DC-11'),
  },
];

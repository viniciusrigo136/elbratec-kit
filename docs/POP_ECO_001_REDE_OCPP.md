# POP-ECO-001 — Diagnóstico de internet e comunicação OCPP

**Status:** rascunho v1 — requer revisão do responsável técnico antes de ativação.
**Origem:** experiências de campo Elbratec (23/11/2026 e 28/11/2026) e manuais AC/DC (referências a conferir nos originais). Casos isolados não são regra universal.
**Implementação:** (a) árvore de decisão versionada como checklist `POP-ECO-001` no motor; (b) artigo de conhecimento (audience `tecnico`, com versão resumida `cliente`).
**Execução pelo bot:** uma etapa por vez; aguardar resultado; registrar; decidir a seguinte. Técnico pode solicitar a lista completa.

## Parâmetros configuráveis (por família/firmware) — `pop_parameters`

| Parâmetro                    | Valor inicial                | Status                                              |
| ---------------------------- | ---------------------------- | --------------------------------------------------- |
| `power_off_seconds`          | 30                           | **proposta operacional, não especificação oficial** |
| `post_boot_wait_seconds`     | 60–120 (usar 90)             | proposta, a validar                                 |
| `max_dhcp_attempts`          | 2                            | proposta                                            |
| `expected_heartbeat_seconds` | sem padrão (caso real ~30 s) | informativo, não critério                           |

## Árvore de decisão

```mermaid
flowchart TD
  P0[P0 Contexto e segurança] --> P1[P1 Configurações básicas]
  P1 -->|corrigido e online| OK[Validar estabilidade e concluir]
  P1 --> P2[P2 DHCP/Auto]
  P2 -->|persistiu e online após P3| OK
  P2 -->|Failed / volta a Manual| P4
  P2 --> P3[P3 Reinício seguro + espera]
  P3 -->|online| OK
  P3 -->|offline| P4[P4 Teste com notebook]
  P4 -->|notebook também sem internet| INFRA[Encaminhar infraestrutura/roteador/provedor]
  P4 -->|notebook OK| P5[P5 IP manual + DNS]
  P5 -->|online após P3| OK
  P5 -->|offline| P6[P6 Infra física / rede alternativa]
  P6 -->|online em outra infra| EVID[Registrar evidência; investigar infra original]
  P6 -->|offline| P7[P7 MAC e plataforma OCPP]
  P7 -->|internet OK, OCPP offline| PLAT[Conferir URL/ID/auth/WS-WSS/TLS]
  P7 --> P8[P8 Firmware/reset e encaminhamento]
```

## Passos

### P0 — Identificar e preservar contexto

Coletar: AC/DC, modelo, série, firmware, app, tipo de conexão (Wi-Fi/Ethernet/4G), plataforma, primeira instalação ou falha após operação normal, alteração recente, status atual. Diferenciar: sem internet · falha OCPP · DHCP que não persiste · desconexão intermitente. Confirmar segurança. Prints **sem senhas/tokens**.

### P1 — Configurações básicas

- Wi-Fi: SSID correto; senha digitada localmente pelo proprietário (**nunca pedir no chat**); sinal; compatibilidade (2,4 GHz se exigido).
- Ethernet: cabo, porta, link visível — sem abrir gabinete (cliente leigo).
- 4G: cobertura, SIM/plano, APN autorizado (se suportado).
- OCPP: modo, WS/WSS, domínio, porta, caminho, ID e autenticação conforme dados oficiais da plataforma.
- **AC via Hardhitter Home:** `My Devices` → carregador → conectar Bluetooth → engrenagem → `Device Settings` → `Parameter Settings`. Conferir `OCPP Communications`, `Platform Connection`, `Smart Recognition` (se suportado), `Distribution Network Type`. A URL completa vem da plataforma. O manual AC distingue ACU6X (Commercial/Home conforme cenário) e ACU7X (Off na orientação exibida) — **validar modelo e firmware antes de alterar**. Não compartilhar credenciais administrativas.

### P2 — Configuração automática

DHCP/Auto → salvar → verificar IP, máscara, gateway, DNS → confirmar persistência. `Failed` ou retorno a `Manual Setting` → registrar e não repetir além de `max_dhcp_attempts`.

### P3 — Reinicializar e esperar

Encerrar recarga; procedimento seguro do modelo; **nunca usar botão de emergência como reset**. Desligado por `power_off_seconds`; após boot completo aguardar `post_boot_wait_seconds` antes de verificar. Não declarar falha antes da espera (o motor bloqueia `reprovado` antes do tempo: pré-condição `elapsed_since_boot >= post_boot_wait_seconds`). Verificar online/`BootNotification` aceita/`Heartbeat` — diretamente só com integração CSMS autorizada; senão, print/confirmação.

### P4 — Teste com notebook Windows

- Ethernet: notebook no mesmo cabo/porta (se externamente acessível e seguro); desativar Wi-Fi/VPN com autorização.
- Wi-Fi: notebook perto do equipamento, mesmo SSID, sem Ethernet simultânea.
- `Windows + R` → `cmd` → Enter. Pedir resultados um por vez:

```cmd
ipconfig /all
ping ENDERECO_DO_GATEWAY
ping 8.8.8.8
nslookup google.com
nslookup DOMINIO_OCPP
arp -a
```

```powershell
Test-NetConnection DOMINIO_OCPP -Port PORTA_OCPP
```

Interpretação (IA com visão sobre prints): identificar adaptador correto, IPv4, máscara, gateway, DHCP, DNS, MAC. Ping pode ser bloqueado (ausência de resposta ≠ sem internet ≠ IP livre). TCP OK ≠ WebSocket/OCPP OK. Notebook também falha → infraestrutura antes do carregador.

### P5 — Configuração manual (se rede OK no notebook e carregador não obtém parâmetros)

- IP livre/reservado na sub-rede correta, **confirmado pelo administrador da rede**; não copiar IP do notebook/gateway; não usar IP público de outra instalação.
- Máscara e gateway conforme adaptador correto; DNS funcional permitido.
- **Experiência prática prioritária: DNS = gateway padrão** quando Auto/DNS anterior falhou e o gateway resolve nomes (caso real). Não é regra universal. DNS público (ex.: 8.8.8.8) só se permitido e funcional.
- Exemplo **ilustrativo** (nunca copiar sem verificar): IP 192.168.1.150 · máscara 255.255.255.0 · gateway 192.168.1.1 · DNS 192.168.1.1.
- Salvar → verificar persistência → P3 → confirmar OCPP e estabilidade.

### P6 — Infraestrutura física e rede alternativa

Ethernet: outro cabo conhecido, cabo curto junto ao switch, outra porta, notebook no mesmo cabo, hub/switch intermediário autorizado; crimpagem, percurso, separação de condutores de potência. DC/pesados: teste por técnico autorizado, sem mover equipamento. Wi-Fi: hotspot/outra rede autorizada, 2,4 GHz, sinal, isolamento de clientes, filtro MAC. 4G: cobertura/APN. Sucesso em outra infra = evidência, não prova isolada.

### P7 — MAC e plataforma

MAC anômalo → comparar interface, identificação original, DHCP; **nunca inventar/clonar MAC**; divergência persistente → TI/fabricante. Internet OK e OCPP offline → URL e ID único, cadastro, autenticação, porta, DNS, WS/WSS, TLS, compatibilidade, logs, versão/firmware. **Nunca dois carregadores com o mesmo ID**. Equipamento substituto de teste somente autorizado e isolado.

### P8 — Firmware/reset e encaminhamento

Problemas conhecidos de app/firmware. Reset de fábrica apenas último recurso, autorizado, com backup de parâmetros e logs. Não apagar banco nem alterar parâmetros críticos indiscriminadamente. Persistindo → relatório + encaminhamento ao responsável (meta: mesmo dia útil).

## Casos de campo (cadastrar como `field_cases`, status "aplicabilidade a confirmar")

- **FC-2026-11-23 — DHCP/Auto falhou:** após alteração/atualização de app, `Failed` e retorno a `Manual Setting`. Notebook confirmou parâmetros; IP manual + reinício restabeleceram; instabilidade inicial, depois estável com Heartbeat ~30 s. Causa firmware/DHCP **suspeita**.
- **FC-2026-11-28 — Ethernet e DNS:** cabo próximo à alimentação trifásica; MAC aparentemente anômalo. Teste junto ao switch com cabo curto e hub, parâmetros via notebook, IP manual, **DNS = gateway**, reinício → restabelecido. Interferência eletromagnética é **hipótese**.

## Critérios de aceitação ligados a este POP

Auto/DHCP `Failed` → avança para P4 e P5; DNS anterior falha e gateway resolve → sugere DNS=gateway e valida após P3; reinício recente → aguarda antes de declarar falha; nenhum pedido de senha no chat.

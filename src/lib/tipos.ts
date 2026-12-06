export type Papel = "cliente" | "admin";

export type Situacao =
  | "agendado"
  | "confirmado"
  | "em_atendimento"
  | "concluido"
  | "nao_realizado"
  | "cancelado";

export type Temperatura = "seco" | "resfriado" | "congelado" | "resfriado_congelado";

export type Perfil = {
  id: string;
  nome: string;
  papel: Papel;
  empresa_id: string | null;
  ativo: boolean;
  empresa: { nome: string } | null;
};

export type Agendamento = {
  id: string;
  codigo: number;
  empresa_id: string;
  data: string; // YYYY-MM-DD
  hora: string; // HH:MM:SS
  situacao: Situacao;
  identificacao_carga: string;
  tipo_veiculo: string | null;
  placa: string | null; // descontinuado na 0005 (só registros antigos)
  peso_toneladas: number | null;
  transportadora: string | null;
  temperatura: Temperatura | null;
  observacoes: string | null;
  chegada_em: string | null;
  inicio_atendimento_em: string | null;
  fim_atendimento_em: string | null;
  cancelado_em: string | null;
  motivo_cancelamento: string | null;
  criado_em: string;
  empresa?: { nome: string } | null;
  anexos?: Anexo[];
};

/** Linha usada na visão mensal: totais do calendário + o que a janela do dia exibe. */
export type AgendamentoResumo = Pick<
  Agendamento,
  | "id"
  | "codigo"
  | "data"
  | "hora"
  | "situacao"
  | "empresa_id"
  | "identificacao_carga"
  | "tipo_veiculo"
  | "peso_toneladas"
  | "transportadora"
  | "temperatura"
  | "motivo_cancelamento"
> & {
  cancelado_pela_operacao: boolean;
  empresa: { nome: string } | null;
  anexos: Anexo[];
};

/** Linha de anexos_agendamento (migração 0007). */
export type Anexo = {
  id: string;
  nome_original: string;
  tipo: "pdf" | "xml";
  tamanho_bytes: number | null;
};

export type Disponibilidade = {
  hora: string;
  capacidade: number;
  ocupadas: number;
  disponivel: boolean;
};

export type EstadoAcao = { erro?: string };

/** Retorno das ações de formulário que também informam sucesso. */
export type EstadoFormulario = {
  erro?: string;
  sucesso?: boolean;
  /** Dados para exibir após criar um usuário (e-mail + senha provisória). */
  credenciais?: { email: string; senha: string };
};

export type Empresa = {
  id: string;
  nome: string;
  cnpj: string | null;
  ativo: boolean;
  criado_em: string;
};

/** Linha de listar_usuarios() (migração 0004). */
export type UsuarioLista = {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  empresa_id: string | null;
  empresa_nome: string | null;
  ativo: boolean;
  criado_em: string;
  ultimo_acesso: string | null;
};

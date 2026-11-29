export type Papel = "cliente" | "admin";

export type Situacao =
  | "agendado"
  | "confirmado"
  | "em_atendimento"
  | "concluido"
  | "nao_realizado"
  | "cancelado";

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
  placa: string | null;
  observacoes: string | null;
  chegada_em: string | null;
  inicio_atendimento_em: string | null;
  fim_atendimento_em: string | null;
  cancelado_em: string | null;
  motivo_cancelamento: string | null;
  criado_em: string;
  empresa?: { nome: string } | null;
};

export type Disponibilidade = {
  hora: string;
  capacidade: number;
  ocupadas: number;
  disponivel: boolean;
};

export type EstadoAcao = { erro?: string };

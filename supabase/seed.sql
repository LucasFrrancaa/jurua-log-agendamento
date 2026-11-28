-- =============================================================================
-- Dados de demonstração — rode no SQL Editor do Supabase DEPOIS de:
--   1. aplicar migrations/0001_schema_inicial.sql
--   2. criar os usuários em Authentication > Users > "Add user"
--      (marque "Auto Confirm User"):
--        admin@demo.com     (administrador da JURUÁ LOG)
--        cliente1@demo.com  (usuário da Empresa Alfa)
--        cliente2@demo.com  (usuário da Empresa Beta)
-- =============================================================================

-- Garante perfil para usuários criados ANTES da migração (o gatilho que cria
-- perfis automaticamente só vale para usuários criados depois dela).
insert into perfis (id, nome)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

insert into empresas (nome, cnpj) values
  ('Empresa Alfa Distribuidora', '11.111.111/0001-11'),
  ('Empresa Beta Comércio',      '22.222.222/0001-22')
on conflict (cnpj) do nothing;

-- Administrador
update perfis p set papel = 'admin', nome = 'Operação JURUÁ LOG'
from auth.users u
where u.id = p.id and u.email = 'admin@demo.com';

-- Clientes vinculados às empresas
update perfis p set empresa_id = e.id, nome = 'Cliente Alfa'
from auth.users u, empresas e
where u.id = p.id and u.email = 'cliente1@demo.com' and e.cnpj = '11.111.111/0001-11';

update perfis p set empresa_id = e.id, nome = 'Cliente Beta'
from auth.users u, empresas e
where u.id = p.id and u.email = 'cliente2@demo.com' and e.cnpj = '22.222.222/0001-22';

-- Conferência
select u.email, p.nome, p.papel, e.nome as empresa
from perfis p
join auth.users u on u.id = p.id
left join empresas e on e.id = p.empresa_id
order by p.papel, u.email;

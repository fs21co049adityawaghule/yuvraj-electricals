-- ============================================================
-- YUVRAJ ELECTRICALS - Supabase PostgreSQL Schema
-- Run this SQL in your Supabase Project -> SQL Editor
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Admin Users
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL DEFAULT 'Yuvraj Shelar',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Employees
CREATE TABLE IF NOT EXISTS employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  age INTEGER CHECK (age >= 18 AND age <= 100),
  email TEXT,
  contact_number TEXT NOT NULL,
  job_role TEXT NOT NULL,
  joining_date DATE NOT NULL,
  monthly_basic_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
  travelling_allowance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  working_hours_per_day NUMERIC(5, 2) NOT NULL DEFAULT 8,
  overtime_wages_per_hour NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sequence helper table or sequence for auto-generated Employee IDs (YE-EMP-001...)
CREATE SEQUENCE IF NOT EXISTS employee_code_seq START 1;

-- 3. Customer Enquiries
CREATE TABLE IF NOT EXISTS customer_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_ref TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  company_name TEXT,
  phone_number TEXT NOT NULL,
  email TEXT,
  requested_service TEXT NOT NULL,
  panel_type TEXT,
  quantity TEXT,
  preferred_contact TEXT NOT NULL DEFAULT 'WhatsApp',
  project_description TEXT NOT NULL,
  communication_source TEXT NOT NULL DEFAULT 'Website' CHECK (communication_source IN ('Website', 'Phone', 'WhatsApp', 'Email')),
  status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Contacted', 'Quotation Sent', 'In Progress', 'Completed', 'Cancelled')),
  assigned_employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Enquiry Attachments
CREATE TABLE IF NOT EXISTS enquiry_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id UUID NOT NULL REFERENCES customer_enquiries(id) ON DELETE CASCADE,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Internal Notes (for Enquiries)
CREATE TABLE IF NOT EXISTS internal_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id UUID NOT NULL REFERENCES customer_enquiries(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL DEFAULT 'Admin',
  note_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Daily Tasks
CREATE TABLE IF NOT EXISTS daily_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  task_date DATE NOT NULL,
  deadline DATE,
  priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High', 'Medium', 'Low')),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  assigned_employee_id UUID REFERENCES employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Attendance Records (Monthly Working Hours & Overtime)
CREATE TABLE IF NOT EXISTS attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
  year INTEGER NOT NULL CHECK (year >= 2000 AND year <= 2100),
  total_working_days NUMERIC(5, 2) NOT NULL DEFAULT 0,
  actual_working_hours NUMERIC(7, 2) NOT NULL DEFAULT 0,
  overtime_hours NUMERIC(7, 2) NOT NULL DEFAULT 0,
  overtime_rate NUMERIC(10, 2) NOT NULL DEFAULT 0,
  overtime_payment NUMERIC(12, 2) NOT NULL DEFAULT 0,
  travelling_allowance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  other_allowances NUMERIC(12, 2) NOT NULL DEFAULT 0,
  deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, month, year)
);

-- 8. Salary Slips
CREATE TABLE IF NOT EXISTS salary_slips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slip_number TEXT UNIQUE NOT NULL,
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  salary_month INTEGER NOT NULL CHECK (salary_month >= 1 AND salary_month <= 12),
  salary_year INTEGER NOT NULL CHECK (salary_year >= 2000 AND salary_year <= 2100),
  employee_code TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  employee_email TEXT,
  job_role TEXT NOT NULL,
  basic_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
  travelling_allowance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  overtime_hours NUMERIC(7, 2) NOT NULL DEFAULT 0,
  overtime_wages_per_hour NUMERIC(10, 2) NOT NULL DEFAULT 0,
  total_overtime_payment NUMERIC(12, 2) NOT NULL DEFAULT 0,
  other_allowances NUMERIC(12, 2) NOT NULL DEFAULT 0,
  deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
  net_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_working_days NUMERIC(5, 2) DEFAULT 0,
  actual_working_hours NUMERIC(7, 2) DEFAULT 0,
  generated_by TEXT DEFAULT 'Admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, salary_month, salary_year)
);

-- 9. App Settings (Company config for admin panel & salary slips)
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast filtering
CREATE INDEX IF NOT EXISTS idx_enquiries_status ON customer_enquiries(status);
CREATE INDEX IF NOT EXISTS idx_enquiries_service ON customer_enquiries(requested_service);
CREATE INDEX IF NOT EXISTS idx_enquiries_source ON customer_enquiries(communication_source);
CREATE INDEX IF NOT EXISTS idx_enquiries_created ON customer_enquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_date ON daily_tasks(task_date);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON daily_tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_emp ON daily_tasks(assigned_employee_id);
CREATE INDEX IF NOT EXISTS idx_slips_emp_period ON salary_slips(employee_id, salary_year DESC, salary_month DESC);

-- Storage Bucket for Enquiry Attachments (private bucket)
INSERT INTO storage.buckets (id, name, public)
VALUES ('enquiry-attachments', 'enquiry-attachments', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Enable Row Level Security (only Service Role key from server accesses DB)
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE enquiry_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE internal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE salary_slips ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- Ensure server-side service_role has full access to tables and sequences
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

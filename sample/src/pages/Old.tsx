import { supabase } from "@/integrations/supabase/client";
// no page links here, so nobody can press it
export const deleteInvoice = (id: string) => supabase.from("invoices").delete().eq("id", id);

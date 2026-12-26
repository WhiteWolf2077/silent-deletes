import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

// says "Request deleted", and the request is still there
export const deleteRequest = async (id: string) => {
  const { error } = await supabase.from("requests").delete().eq("id", id);
  if (error) return toast.error("Could not delete the request");
  toast.success("Request deleted");
};

// works, the table has a rule for it
export const deleteNote = async (id: string) => {
  await supabase.from("notes").delete().eq("id", id);
};

// refused as well, but this one notices: .single() turns an empty answer into an error
export const markPaid = async (id: string) => {
  const { error } = await supabase.from("invoices").update({ paid: true }).eq("id", id).select().single();
  if (error) toast.error("Could not save");
};
export default () => null;

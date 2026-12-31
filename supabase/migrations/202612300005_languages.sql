alter table public.profiles drop constraint profiles_language_check,
 add constraint profiles_language_check check(language in ('English','Hinglish','Hindi','Bengali','Gujarati','Tamil','Telugu','Japanese'));
alter table public.projects drop constraint projects_client_language_check,
 add constraint projects_client_language_check check(client_language in ('English','Hinglish','Hindi','Bengali','Gujarati','Tamil','Telugu','Japanese'));
notify pgrst,'reload schema';

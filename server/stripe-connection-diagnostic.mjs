const reasons={
 connect_profile_not_submitted:'Le profil Stripe Connect de Naïtea doit être complété dans les paramètres Connect de Stripe.',
 account_create_activation_required:'Stripe demande de terminer l’activation du compte plateforme Naïtea avant de connecter une professionnelle.',
 connect_identity_not_verified:'Stripe demande de terminer la vérification du compte plateforme Naïtea.',
 accounts_v2_access_blocked:'Stripe n’a pas activé l’accès Accounts v2 pour ce compte plateforme.',
 account_token_required:'Stripe exige une transmission sécurisée des informations du compte. Naïtea doit adapter cette étape de connexion.',
 account_terms_of_service_not_accepted:'Stripe demande l’acceptation du contrat du compte avant d’activer ses paiements.',
 account_creation_liability_unacknowledged:'Stripe demande de confirmer les responsabilités de la plateforme dans ses paramètres Connect.',
 account_creation_requirement_collection_unacknowledged:'Stripe demande de confirmer les modalités de collecte des informations dans ses paramètres Connect.',
 account_creation_liability_unacknowledged_and_identity_verification_incomplete:'Stripe demande de terminer la vérification et les paramètres Connect de la plateforme.',
 account_creation_requirement_collection_and_liability_unacknowledged:'Stripe demande de terminer les paramètres Connect de la plateforme.',
 account_creation_requirement_collection_and_liability_unacknowledged_and_identity_verification_incomplete:'Stripe demande de terminer la vérification et les paramètres Connect de la plateforme.',
 account_creation_requirement_collection_unacknowledged_and_identity_verification_incomplete:'Stripe demande de terminer la vérification et les paramètres Connect de la plateforme.',
 cannot_create_connected_account:'Le compte plateforme Naïtea n’est pas encore autorisé par Stripe à connecter une professionnelle.',
 cannot_create_new_account_rejected:'Stripe refuse la création de comptes pour cette plateforme. Une vérification auprès de Stripe est nécessaire.',
 account_creation_blocked_due_to_suspicious_activity:'Stripe demande une vérification dans son tableau de bord avant d’autoriser cette connexion.',
 account_country_unsupported_currency:'Stripe refuse la devise choisie pour le pays du compte.',
 account_controller_unsupported_configuration:'Stripe refuse la configuration Connect demandée. Naïtea doit vérifier cette configuration.',
 account_controller_unsupported_configuration_private_preview:'Stripe refuse la configuration Connect demandée pour cet accès Accounts v2.',
 account_controller_ua_unsupported_configuration:'Stripe refuse la configuration Connect demandée pour cet accès Accounts v2.',
 account_capability_not_supported:'Stripe n’autorise pas la fonctionnalité de paiement demandée pour ce compte.',
 account_configuration_not_supported:'Stripe n’autorise pas la configuration demandée pour ce compte.',
 parameter_unknown:'Stripe refuse un paramètre envoyé par Naïtea. La connexion doit être corrigée.',
 parameter_invalid_empty:'Stripe demande un paramètre manquant dans la connexion Naïtea.',
 parameter_missing:'Stripe demande un paramètre manquant dans la connexion Naïtea.',
 idempotency_key_in_use:'Stripe traite déjà cette demande de connexion. Conservez sa référence pour vérification.'
};
const codes=new Set([...Object.keys(reasons),'account_creation_invalid','account_creation_identity_verification_incomplete','account_creation_losses_collector_unavailable','capability_cannot_be_unrequested_due_to_other_capability_requirement','capability_not_available_for_dashboard_type','capability_not_available_for_entity_type_in_country','capability_not_available_for_loss_collector','capability_not_available_in_country','capability_not_available_in_platform_country','capability_not_available_without_other_capability','capability_not_available_without_other_capability_in_country','configuration_creation_invalid','cross_border_connected_account_creation_not_allowed','can_create_platform_owned_onboarding_accounts_required','param_alongside_account_token','invalid_account_token','resource_missing','api_key_expired','api_key_invalid','insufficient_permissions','invalid_api_version','parameter_invalid_integer','parameter_invalid_enum']);
const parameters=new Set(['account','account_token','identity','identity.country','identity.entity_type','dashboard','defaults','defaults.currency','defaults.responsibilities','defaults.responsibilities.fees_collector','defaults.responsibilities.losses_collector','configuration','configuration.merchant','configuration.merchant.capabilities','configuration.merchant.capabilities.card_payments','configuration.merchant.capabilities.card_payments.requested','include','use_case','use_case.type','use_case.account_onboarding','use_case.account_onboarding.collection_options','use_case.account_onboarding.collection_options.fields','use_case.account_onboarding.refresh_url','use_case.account_onboarding.return_url']);
export function redactStripeConnectionMessage(value,secrets=[]){
 if(typeof value!=='string')return null;
 let text=value;
 for(const secret of secrets)if(typeof secret==='string'&&secret.length>=10)text=text.split(secret).join('[masqué]');
 text=text.replace(/\b(?:sk|rk|pk)_(?:test|live)_[A-Za-z0-9_.*…-]+|\bsb_(?:secret|publishable)_[A-Za-z0-9_.*…-]+|\bwhsec_[A-Za-z0-9_.*…-]+/g,'[masqué]')
  .replace(/\bBearer\s+[^\s,;]+/gi,'[masqué]')
  .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[masqué]')
  .replace(/https?:\/\/[^\s"'<>]+/gi,'[adresse masquée]')
  .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi,'[email masqué]')
  .replace(/\b[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b/gi,'[identifiant masqué]')
  .replace(/\b(?:acct|cus|pi|cs|re|tok|btok)_[A-Za-z0-9_]+/g,'[identifiant masqué]')
  .replace(/\+\d[\d\s().-]{7,}\d|\b0[1-9](?:[\s.-]?\d){8}\b/g,'[téléphone masqué]')
  .replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();
 return text?text.slice(0,600):null;
}
export function stripeConnectionError(value,secrets=[]){
 const e=value?.error,raw=e?.message??value?.message;let code=[e?.code,e?.type,value?.code,value?.type].find(v=>typeof v==='string'&&codes.has(v))||null;
 const accountsV2Disabled=typeof raw==='string'&&/^Accounts v2 is not enabled for your sandbox merchant\b/.test(raw);
 if(!code&&accountsV2Disabled)code='accounts_v2_access_blocked';
 const p=typeof e?.param==='string'?e.param.replace(/\[([^\]]+)\]/g,'.$1'):null;
 let message=redactStripeConnectionMessage(raw,secrets);
 if(accountsV2Disabled){
  const links=[];
  for(const candidate of raw.match(/https:\/\/[^\s"'<>`]+/g)||[]){try{const u=new URL(candidate.replace(/[),.;]+$/,''));if(u.origin!=='https://dashboard.stripe.com'||u.username||u.password||!/^(?:\/acct_[A-Za-z0-9]+)?\/(?:test\/)?(?:settings\/[A-Za-z0-9/_-]+|connect(?:\/overview)?|register\/connect|(?:billing\/)?accounts[-_]v2)\/?$/.test(u.pathname)||/(?:sk|rk|pk)_(?:test|live)_|sb_secret_|whsec_|eyJ/.test(u.pathname))continue;const link=u.origin+u.pathname;if(!links.includes(link))links.push(link);}catch{}}
  const merchant=raw.match(/^Accounts v2 is not enabled for your sandbox merchant (acct_[A-Za-z0-9]{1,100})(?:\W|$)/)?.[1];
  const suffix=(merchant?' Compte Stripe concerné : '+merchant+'.':'')+(links.length?' Réglages Stripe : '+links.slice(0,2).join(' '):'');if(suffix&&suffix.length<500)message=(message||'').slice(0,600-suffix.length)+suffix;
 }
 return{code,parameter:parameters.has(p)?p:null,message,reason:reasons[code]||null};
}

/*
 * API DE DÉMONSTRATION ALL BUSINESS
 * Cette couche simule les appels qui seront plus tard reliés au backend réel.
 * Aucun numéro de téléphone de prestataire n'est exposé dans les profils publics.
 */
(function () {
  const providers = [
    {id:'p1',slug:'jean-mouyondzi',name:'Jean Mouyondzi',job:'Technicien en plomberie',sector:'Bâtiment',city:'Brazzaville',district:'Moungali',company:'Mouyondzi Services',rating:4.8,reviews:18,experience:'9 ans d’expérience',bio:'Technicien spécialisé dans les installations sanitaires, la réparation des fuites et l’entretien des réseaux de plomberie. J’accompagne les particuliers et les entreprises dans leurs travaux de plomberie.',skills:['Installation sanitaire','Recherche de fuites','Entretien des canalisations','Dépannage'],photo:'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=700&q=85',gallery:['https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1607472586893-edb57bdc0e39?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1581244277943-fe4a9c777189?auto=format&fit=crop&w=700&q=80'],reviewsList:[{name:'Client vérifié',text:'Intervention sérieuse et travail soigné.'},{name:'Client vérifié',text:'Bonne communication et respect des engagements.'}]},
    {id:'p2',slug:'christelle-ngoma',name:'Christelle Ngoma',job:'Technicienne informatique',sector:'Informatique',city:'Brazzaville',district:'Poto-Poto',company:'CN Assistance Numérique',rating:4.9,reviews:12,experience:'6 ans d’expérience',bio:'Professionnelle de l’assistance informatique, de la maintenance des ordinateurs et de l’accompagnement numérique. J’interviens auprès des particuliers et des petites structures.',skills:['Maintenance informatique','Installation logicielle','Diagnostic','Assistance utilisateur'],photo:'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=700&q=85',gallery:['https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1581092921461-eab62e97a780?auto=format&fit=crop&w=700&q=80'],reviewsList:[{name:'Client vérifié',text:'Diagnostic rapide et explications très claires.'}]},
    {id:'p3',slug:'patrick-massamba',name:'Patrick Massamba',job:'Électricien bâtiment',sector:'Bâtiment',city:'Pointe-Noire',district:'Centre-ville',company:'Massamba Électricité',rating:4.7,reviews:9,experience:'11 ans d’expérience',bio:'Électricien spécialisé dans les installations domestiques, la mise aux normes et la maintenance électrique. J’accorde une attention particulière à la sécurité des installations.',skills:['Installation électrique','Dépannage','Maintenance','Éclairage'],photo:'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=700&q=85',gallery:['https://images.unsplash.com/photo-1621905251918-48416bd8575a?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1581092160562-40aa08e78837?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=700&q=80'],reviewsList:[{name:'Client vérifié',text:'Travail propre et ponctuel.'}]},
    {id:'p4',slug:'aline-ibara',name:'Aline Ibara',job:'Spécialiste transport et logistique',sector:'Transport',city:'Brazzaville',district:'Bacongo',company:'Ibara Logistique',rating:4.6,reviews:7,experience:'8 ans d’expérience',bio:'Professionnelle de la coordination logistique et de l’organisation des transports. Elle accompagne les clients dans la préparation et le suivi de leurs besoins de déplacement et de livraison.',skills:['Coordination logistique','Livraison','Organisation de transport'],photo:'https://images.unsplash.com/photo-1551836022-d5d88e9218df?auto=format&fit=crop&w=700&q=85',gallery:['https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=700&q=80'],reviewsList:[{name:'Client vérifié',text:'Bonne organisation de la prestation.'}]},
    {id:'p5',slug:'brice-okon',name:'Brice Okon',job:'Technicien froid et climatisation',sector:'Bâtiment',city:'Dolisie',district:'Centre-ville',company:'Okon Froid Services',rating:4.8,reviews:14,experience:'13 ans d’expérience',bio:'Technicien en installation, entretien et dépannage des réfrigérateurs, congélateurs et climatiseurs. Il réalise également des diagnostics et des opérations de maintenance.',skills:['Climatisation','Froid domestique','Installation','Dépannage'],photo:'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=700&q=85',gallery:['https://images.unsplash.com/photo-1631545806609-4f4c1e6e9a6c?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1621905252507-b35492cc74b4?auto=format&fit=crop&w=700&q=80'],reviewsList:[{name:'Client vérifié',text:'Bonne maîtrise technique.'}]},
    {id:'p6',slug:'sarah-mbemba',name:'Sarah Mbemba',job:'Professionnelle de santé',sector:'Santé',city:'Brazzaville',district:'Mfilou',company:'Services Santé Mbemba',rating:4.9,reviews:6,experience:'7 ans d’expérience',bio:'Professionnelle de santé proposant un accompagnement et des services adaptés à son domaine de compétence, dans le respect de la confidentialité et des bonnes pratiques.',skills:['Accompagnement','Prévention','Conseil et orientation'],photo:'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=700&q=85',gallery:['https://images.unsplash.com/photo-1576091160550-2173dba999ef?auto=format&fit=crop&w=700&q=80','https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=700&q=80'],reviewsList:[{name:'Client vérifié',text:'Accompagnement professionnel et rassurant.'}]}
  ];
  const products = [
    {id:'a1',name:'Ordinateur portable professionnel',category:'Électronique',price:'285 000 FCFA',seller:'Digital Market',image:'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=700&q=80',tag:'Sélection vendeur'},
    {id:'a2',name:'Fauteuil de bureau ergonomique',category:'Maison',price:'95 000 FCFA',seller:'Confort Maison',image:'https://images.unsplash.com/photo-1505843490701-5be5d8b1b3d8?auto=format&fit=crop&w=700&q=80',tag:'Offre du moment'},
    {id:'a3',name:'Perceuse électrique',category:'Équipement',price:'48 500 FCFA',seller:'Pro Équipement',image:'https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=700&q=80',tag:'Équipement'},
    {id:'a4',name:'Téléphone intelligent',category:'Électronique',price:'145 000 FCFA',seller:'Digital Market',image:'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=700&q=80',tag:'Nouveauté'}
  ];
  const accounts = [];
  const requests = [];
  const delay = (value) => new Promise(resolve => setTimeout(() => resolve(value), 280));
  const normalize = (s) => String(s || '').toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  window.AllBusinessAPI = {
    async getProviders(filters={}) {
      let rows = [...providers];
      if(filters.query){const q=normalize(filters.query);rows=rows.filter(p=>normalize([p.name,p.job,p.sector,p.city,p.district,p.company].join(' ')).includes(q));}
      if(filters.city && filters.city!=='Toutes') rows=rows.filter(p=>p.city===filters.city);
      if(filters.sector && filters.sector!=='Tous') rows=rows.filter(p=>p.sector===filters.sector);
      return delay(rows);
    },
    async getProviderBySlug(slug){return delay(providers.find(p=>p.slug===slug)||null);},
    async getProducts(filters={}) {
      let rows=[...products];
      if(filters.query){const q=normalize(filters.query);rows=rows.filter(p=>normalize([p.name,p.category,p.seller].join(' ')).includes(q));}
      if(filters.category && filters.category!=='Tous') rows=rows.filter(p=>p.category===filters.category);
      return delay(rows);
    },
    async register(payload){
      if(accounts.some(a=>a.email===payload.email)) return {ok:false,message:'Cette adresse e-mail est déjà utilisée dans cette démonstration.'};
      const account={id:'demo-'+Date.now(),name:payload.name,email:payload.email,type:payload.type};accounts.push(account);
      return delay({ok:true,account});
    },
    async login(payload){
      const account=accounts.find(a=>a.email===payload.email);
      // Démonstration : les identifiants réels ne sont ni vérifiés ni enregistrés.
      if(!payload.email || !payload.password || payload.password.length<4) return delay({ok:false,message:'Renseignez une adresse e-mail et un mot de passe valide.'});
      return delay({ok:true,account:account||{id:'demo-session',name:'Utilisateur de démonstration',email:payload.email,type:'particulier'}});
    },
    async createServiceRequest(payload){
      const request={id:'AB-DEMO-'+(requests.length+1).toString().padStart(4,'0'),createdAt:new Date().toISOString(),status:'Demande reçue',...payload};requests.push(request);return delay({ok:true,request});
    },
    getDemoRequests(){return [...requests];}
  };
})();

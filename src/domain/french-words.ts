/** « Clé=valeur;… » : bien plus court qu'un objet, pour plusieurs centaines de mots. */
const words = (list: string): ReadonlyMap<string, string> =>
  new Map(
    list
      .replaceAll("\n", "")
      .split(";")
      .map((pair) => pair.split("=") as [string, string]),
  );

/** Les sous-types, comme sur les cartes françaises imprimées. */
export const SUBTYPES =
  words(`Adventure=aventure;Advisor=conseiller;Aetherborn=éthérien;Ajani=Ajani;Alien=extraterrestre;
Ally=allié;Aminatou=Aminatou;Angel=ange;Antelope=antilope;Ape=grand singe;Arcane=arcane;
Archer=archer;Archon=archonte;Arlinn=Arlinn;Armadillo=tatou;Artificer=artificier;
Ashiok=Ashiok;Assassin=assassin;Assembly-Worker=ouvrier spécialisé;Astartes=astartes;
Aura=aura;Avatar=avatar;Azra=azra;Background=passé;Badger=blaireau;Bahamut=Bahamut;
Barbarian=barbare;Bard=barde;Basilisk=basilic;Bat=chauve-souris;Bear=ours;Beast=bête;
Beaver=castor;Beholder=tyrannœil;Berserker=berserker;Bird=oiseau;Boar=sanglier;Bolas=Bolas;
Brushwagg=bosquérisson;C'tan=c'tan;Calix=Calix;Camel=chameau;Capybara=capybara;
Carrier=propagateur;Cartouche=cartouche;Case=affaire;Cat=chat;Cave=caverne;Centaur=centaure;
Chandra=Chandra;Chimera=chimère;Citizen=citoyen;Class=classe;Cleric=clerc;Clown=clown;
Clue=indice;Construct=construction;Coward=couard;Coyote=coyote;Crab=crabe;Crocodile=crocodile;
Curse=malédiction;Custodes=custodes;Cyberman=cyberman;Cyclops=cyclope;Dakkon=Dakkon;
Dalek=dalek;Daretti=Daretti;Dauthi=dauthi;Demigod=demi-dieu;Demon=démon;Desert=désert;
Detective=détective;Devil=diable;Dihada=Dihada;Dinosaur=dinosaure;Djinn=djinn;Doctor=docteur;
Dog=chien;Domri=Domri;Dovin=Dovin;Dragon=dragon;Drake=drakôn;Dreadnought=dreadnought;
Drone=drone;Druid=druide;Dryad=dryade;Dwarf=nain;Efreet=éfrit;Egg=œuf;Elder=ancêtre;
Eldrazi=eldrazi;Elemental=élémental;Elephant=éléphant;Elf=elfe;Elk=élan;Ellywick=Ellywick;
Elminster=Elminster;Elspeth=Elspeth;Equipment=équipement;Eye=œil;Faerie=peuple fée;
Fish=poisson;Food=nourriture;Forest=forêt;Fortification=fortification;Fox=renard;
Fractal=fractale;Freyalise=Freyalise;Frog=grenouille;Fungus=fongus;Gargoyle=gargouille;
Garruk=Garruk;Gate=porte;Giant=géant;Gideon=Gideon;Gith=gith;Glimmer=nitescence;Gnoll=gnoll;
Gnome=gnome;Goat=chèvre;Goblin=gobelin;God=dieu;Golem=golem;Gorgon=gorgonoïde;Gremlin=gremlin;
Griffin=griffon;Grist=Grist;Hag=mégère;Halfling=halfelin;Hamster=hamster;Harpy=harpie;
Hellion=monstruosité;Hippo=hippopotame;Hippogriff=hippogriffe;Homarid=homaride;
Homunculus=homoncule;Horror=horreur;Horse=cheval;Human=humain;Hydra=hydre;Hyena=hyène;
Illusion=illusion;Imp=diablotin;Incarnation=incarnation;Inquisitor=inquisiteur;Insect=insecte;
Island=île;Jace=Jace;Jackal=chacal;Jared=Jared;Jaya=Jaya;Jellyfish=méduse;
Juggernaut=djaggernaut;Kaito=Kaito;Karn=Karn;Kasmina=Kasmina;Kavu=kavru;Kaya=Kaya;Kirin=kirin;
Kithkin=sangami;Knight=chevalier;Kobold=kobold;Kor=kor;Koth=Koth;Kraken=kraken;Lair=repaire;
Lammasu=lamassu;Leech=sangsue;Lesson=leçon;Leviathan=léviathan;Lhurgoyf=lhurgoyf;
Liliana=Liliana;Lizard=lézard;Locus=site;Lolth=Lolth;Lukka=Lukka;Manticore=manticore;
Masticore=masticore;Mercenary=mercenaire;Merfolk=ondin;Minion=mignon;Minotaur=minotaure;
Minsc=Minsc;Mite=puce;Mole=taupe;Monk=moine;Monkey=singe;Moonfolk=lunaréen;
Mordenkainen=Mordenkainen;Mount=monture;Mountain=montagne;Mouse=souris;Mutant=mutant;Myr=myr;
Mystic=mystique;Nahiri=Nahiri;Narset=Narset;Nautilus=nautile;Necron=nécron;Nephilim=nephilim;
Nightmare=cauchemar;Niko=Niko;Ninja=ninja;Nissa=Nissa;Nixilis=Nixilis;Noble=noble;
Nomad=nomade;Nymph=nymphe;Octopus=pieuvre;Ogre=ogre;Oko=Oko;Omen=présage;Ooze=limon;Orc=orque;
Otter=loutre;Ouphe=orphe;Ox=bovidé;Peasant=paysan;Pegasus=pégase;Pest=parasite;Phoenix=phénix;
Phyrexian=phyrexian;Pilot=pilote;Pirate=pirate;Plains=plaine;Plant=plante;Porcupine=porc-épic;
Possum=opossum;Praetor=praetor;Primarch=primarque;Processor=convertisseur;
Quintorius=Quintorius;Rabbit=lapin;Raccoon=raton-laveur;Ral=Ral;Ranger=ranger;Rat=rat;
Rebel=rebelle;Rhino=rhinocéros;Robot=robot;Rogue=gredin;Room=pièce;Rowan=Rowan;Rune=rune;
Saga=saga;Saheeli=Saheeli;Salamander=salamandre;Samurai=samouraï;Saproling=saprobionte;
Sarkhan=Sarkhan;Satyr=satyre;Scarecrow=épouvantail;Scientist=scientifique;Scorpion=scorpion;
Scout=éclaireur;Seal=phoque;Serpent=grand serpent;Shade=ombre;Shaman=shamane;
Shapeshifter=changeforme;Shark=requin;Sheep=mouton;Shrine=reliquaire;Siege=siège;Siren=sirène;
Sivitri=Sivitri;Skeleton=squelette;Skunk=moufette;Slith=slith;Sliver=slivoïde;Sloth=paresseux;
Slug=limace;Snail=escargot;Snake=serpent;Soldier=soldat;Sorin=Sorin;Specter=spectre;
Spellshaper=sortisan;Sphere=sphère;Sphinx=sphinx;Spider=araignée;Spirit=esprit;Squid=calamar;
Squirrel=écureuil;Starfish=étoile de mer;Survivor=survivant;Swamp=marais;Synth=synthétique;
Tamiyo=Tamiyo;Tasha=Tasha;Teferi=Téfeiri;Teyo=Teyo;Tezzeret=Tezzeret;Thopter=mécanoptère;
Thrull=srâne;Tibalt=Tibalt;Tiefling=tieffelin;Town=ville;Toy=jouet;Trap=piège;Treasure=trésor;
Treefolk=sylvin;Trilobite=trilobite;Troll=troll;Turtle=tortue terrestre;Tyranid=tyranide;
Tyvar=Tyvar;Ugin=Ugin;Unicorn=licorne;Vampire=vampire;Varmint=vermine;Vedalken=vedalken;
Vehicle=véhicule;Vivien=Vivien;Vronos=Vronos;Wall=mur;Walrus=morse;Warlock=psychagogue;
Warrior=guerrier;Weasel=belette;Weird=anomalie;Werewolf=loup-garou;Whale=baleine;Will=Will;
Wizard=sorcier;Wolf=loup;Wolverine=glouton;Wombat=wombat;Worm=ver;Wraith=apparition;
Wrenn=Wrenn;Wurm=guivre;Xenagos=Xénagos;Yanggu=Yanggu;Yanling=Yanling;Yeti=yeti;Zariel=Zariel;
Zombie=zombie`);

/** Les capacités qui s'écrivent seules, sans ce qui les suit : « équipement {2} ». */
export const KEYWORDS = words(`affinity for artifacts=affinité pour les artefacts;
affinity for equipment=affinité pour les équipements;afflict=affliction;afterlife=au-delà;
annihilator=annihilateur;ascend=ascension;backup=main-forte;bargain=négociation;
basic landcycling=recyclage de terrain de base;battle cry=cri de guerre;bestow=grâce;
blitz=blitz;bloodthirst=soif de sang;cascade=cascade;changeling=changelin;
compleated=parachevé;convoke=convocation;craft with artifact=façonnez avec un artefact;
crew=pilotage;cycling=recyclage;dash=précipitation;daybound=diurne;deathtouch=contact mortel;
defender=défenseur;delve=fouille;dethrone=détrônement;devoid=carence;devour=dévorement;
disguise=déguisement;disturb=perturbation;doctor's companion=compagnon du docteur;
double strike=double initiative;dredge=dragage;echo=écho;embalm=embaumement;emerge=émergence;
enchant artifact=enchanter : artefact;
enchant artifact or creature=enchanter : artefact ou créature;
enchant creature=enchanter : créature;
enchant creature an opponent controls=enchanter : une créature qu'un adversaire contrôle;
enchant creature or planeswalker an opponent controls=enchanter : créature ou planeswalker qu'un adversaire contrôle;
enchant creature or vehicle=enchanter : créature ou véhicule;
enchant creature you control=enchanter : une créature que vous contrôlez;
enchant land=enchanter : terrain;
enchant land you control=enchanter : terrain que vous contrôlez;
enchant nonland permanent=enchanter : permanent non-terrain;
enchant opponent=enchanter : adversaire;enchant permanent=enchanter : permanent;
enchant planeswalker=enchanter : planeswalker;enchant player=enchanter : joueur;encore=encore;
enlist=enrôlement;equip=équipement;equip legendary creature=équipement de créature légendaire;
eternalize=éternalisation;evoke=évocation;evolve=évolution;exalted=exaltation;
exploit=exploitation;extort=extorsion;fabricate=fabrication;fear=peur;first strike=initiative;
flanking=débordement;flash=flash;flying=vol;for mirrodin!=pour Mirrodin !;
forestcycling=recyclage de forêt;forestwalk=traversée des forêts;foretell=prédiction;
fortify=fortification;freerunning=course libre;graft=greffe;haste=célérité;haunt=hantise;
hexproof=défense talismanique;
hexproof from monocolored=défense talismanique contre le monochrome;hideaway=cachette;
improvise=improvisation;indestructible=indestructible;infect=infection;
intimidate=intimidation;islandcycling=recyclage d'île;islandwalk=traversée des îles;
kicker=kick;level up=montée de niveau;lifelink=lien de vie;living weapon=arme vivante;
madness=folie;megamorph=mégamue;melee=mêlée;menace=menace;mentor=mentor;miracle=miracle;
mobilize=mobilisation;modular=modularité;morph=mue;mountaincycling=recyclage de montagne;
mutate=mutation;myriad=myriade;nightbound=nocturne;ninjutsu=ninjutsu;offspring=progéniture;
outlast=résilience;partner=partenariat;persist=persistance;plainscycling=recyclage de plaine;
plot=complot;protection from black=protection contre le noir;
protection from blue=protection contre le bleu;
protection from multicolored=protection contre le multicolore;
protection from vampires=protection contre les vampires;
protection from white=protection contre le blanc;
protection from white and from black=protection contre le blanc et contre le noir;
prowess=prouesse;prowl=incursion;ravenous=voracité;reach=portée;read ahead=lecture rapide;
reconfigure=reconfiguration;riot=émeute;saddle=seller;scavenge=récupération;shadow=distorsion;
shroud=linceul;skulk=furtivité;soulbond=association d'âmes;
splice onto arcane=imprégnation d'arcane;split second=fraction de seconde;squad=escouade;
start your engines!=allumez les moteurs !;storm=déluge;swampcycling=recyclage de marais;
swampwalk=traversée des marais;toxic=toxique;training=entraînement;trample=piétinement;
transmute=transmutation;umbra armor=armure totémique;undying=survivance;unearth=exhumation;
unleash=emportement;vanishing=disparition;vigilance=vigilance;ward=parade`);

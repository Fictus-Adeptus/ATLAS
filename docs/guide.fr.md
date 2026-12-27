# ATLAS · Guide en français

[Retour au projet](../README.md) · [Recherche](recherche.png) · [Thème sombre](nuit.png)

## Démarrage sous Windows

1. Décompresser entièrement l’archive dans un dossier local. Utiliser un ordinateur Windows x64 compatible AVX2 avec Python 3.12 x64 installé, version utilisée lors des vérifications.
2. Ouvrir `Lancer_ATLAS.cmd`. La première exécution crée un environnement virtuel et installe les dépendances Python via Internet. Les données, le modèle et l’index dense sont déjà inclus.
3. Le navigateur ouvre ATLAS sur `http://127.0.0.1:8766` (ou sur un autre port libre si celui-ci est occupé). Saisir une description en anglais, choisir une méthode et éventuellement une catégorie. Fermer la fenêtre du terminal pour arrêter l’application.

## Découvrir l’interface

Saisissez une requête ou sélectionnez un exemple pour ouvrir les résultats. Le bouton **Réglages et historique** donne accès aux méthodes et aux catégories avant la recherche. Le logo ATLAS ramène à l’accueil.

- Le bouton soleil/lune alterne entre les deux thèmes. Le bouton de pause fige le décor. Le réglage est conservé dans le navigateur.
- Lancez une des recherches proposées ou décrivez une entité en anglais. Lors de la saisie d’un titre, ATLAS suggère des entités présentes dans le corpus. Les flèches et Entrée permettent de choisir une suggestion. La touche `/` place le curseur dans la recherche.
- Choisissez une méthode, une catégorie, 5, 10 ou 20 résultats. Le curseur d’équilibre permet de régler la part sémantique de la fusion hybride. Le panneau **Analyse de la requête** indique les termes reconnus par BM25, les termes inconnus et le nombre de notices candidates.
- Épinglez jusqu’à trois résultats et ouvrez **Comparateur** pour examiner leurs descriptions, leurs extraits et les scores mesurés à la recherche d’origine. Les six dernières recherches et les notices épinglées sont conservées localement dans le navigateur. Effacez l'historique ou retirez les fiches via les boutons correspondants.
- Le réglage du thème, l'historique et le comparateur sont liés à l'origine locale du site dans le navigateur. Si ATLAS démarre sur un autre port ou un autre navigateur, ces préférences locales peuvent différer.

Il est également possible de démarrer manuellement :

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe app.py
```

ATLAS utilise le port 8766 par défaut. Il choisit automatiquement un port libre si ce port est occupé et affiche et ouvre sa propre URL. Pour utiliser un port particulier, exécuter par exemple `.venv\Scripts\python.exe app.py --port 8767`.

## Recherche

- **BM25** : index inversé, fréquence des termes, normalisation par longueur du document. Les correspondances sont mises en évidence dans la phrase retenue.
- **Sémantique** : embeddings produits par l’export ONNX officiel de Sentence Transformers all-MiniLM-L6-v2, pooling moyen masqué, normalisation L2 et classement par similarité cosinus. L’extrait choisi est la phrase la plus proche sémantiquement. Le surlignage signale les mots communs à la requête.
- **Hybride** : fusion pondérée de rangs RRF (constante 60). À 50 % les deux méthodes contribuent à égalité, ce qui reproduit exactement la configuration évaluée. Les autres positions du curseur modifient le classement suivant les poids choisis. À 0 %, seuls les résultats BM25 positifs sont conservés. À 100 %, le classement dense est utilisé. Le score est une valeur de classement, sans interprétation probabiliste.
- Le filtre de catégorie s’applique à l’ensemble des candidats avant le classement.

Les fiches affichent le titre, la catégorie, le score, l’extrait et la notice originale. Le modèle et le corpus utilisent l’anglais, même si l’interface est française.

## Reproduire les mesures

Une exécution de référence à 50/50 a généré les résultats présentés dans l’onglet **Évaluation**. Les classements ont été vérifiés après la refonte. Les poids personnalisés de l’interface ne sont pas inclus dans cette évaluation. Pour recalculer :

```powershell
.venv\Scripts\python.exe evaluate.py
```

Le corpus comprend 1 400 entités (100 par catégorie) et 16 requêtes écrites manuellement. Il s’agit d’un échantillon équilibré de développement. Les scores ne sont extrapolables ni à l’ensemble de DBpedia, ni à une évaluation indépendante. Les requêtes, les annotations et les rangs mesurés sont fournis dans `data/queries.json` et `data/evaluation.json`. Voir [la provenance des données](../DATASET_NOTES.md) pour la provenance, la méthode de sélection et les licences.

Pour reproduire intégralement le corpus et l’export du modèle à partir de leurs sources respectives, exécuter `python data/prepare.py`, puis `python data/download_model.py`. Cela nécessite Internet. L’index dense est automatiquement recalculé si le corpus a changé.

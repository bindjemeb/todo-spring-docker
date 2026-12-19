# Stage 1: Build the Spring Boot JAR with Maven on  part  d' une  image  contenant  maven et  jdk
FROM maven:3.9-eclipse-temurin-21 AS build
# on se  positionne  dans le  repertoire de travail
WORKDIR /app
#copie
COPY pom.xml .
#on telecharge les  dependances
RUN mvn -B dependency:go-offline
#copie du code source  ,  puis genère un  jar dans /app/target/  en  evitant  les  tests
COPY src ./src
RUN mvn -B clean package -DskipTests

# Stage 2: Lightweight runtime image   (on repart d' une  image  légère ne  contenant que  le  jre 21)
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
#renomme  le  jar  n  aap.jar
COPY --from=build /app/target/*.jar app.jar
#document que  springboot  ecoute  le  port  8080  a  l  intérieur du conteneur  ,  le  vrai lien extérieur est dans  docker-compose.yml
EXPOSE 8080
#commande lancée  quand  le container démarre
ENTRYPOINT ["java", "-jar", "app.jar"]

pipeline {
    agent any

    environment {
        PATH = "C:\\Program Files\\Docker\\Docker\\resources\\bin;${env.PATH}"
        COMPOSE_PROJECT_NAME = 'todo-spring-docker'
    }

    stages {
        stage('Vérification des outils') {
            steps {
                bat 'git --version'
                bat 'docker --version'
                bat 'docker compose version'
            }
        }

        stage('Build (Maven + Image Docker)') {
            steps {
                bat 'docker compose build'
            }
        }

        stage('Déploiement (Docker Compose)') {
            steps {
                bat 'docker compose up -d --force-recreate --remove-orphans'
            }
        }

        stage('Test de santé (API + Frontend + Observabilité)') {
            steps {
                bat 'powershell -NoProfile -ExecutionPolicy Bypass -Command "$ready=$false; for($i=1;$i -le 30;$i++){ try{ $r=Invoke-WebRequest -Uri http://localhost:8080/api/health -UseBasicParsing -TimeoutSec 3; if($r.StatusCode -eq 200){ Write-Host (\'API /api/health OK (HTTP 200) apres \' + $i + \' tentative(s).\'); $ready=$true; break } } catch{ Write-Host (\'En attente de Spring Boot (\' + $i + \'/30)...\'); Start-Sleep -Seconds 2 } }; if(-not $ready){ exit 1 }; $svc=Invoke-WebRequest -Uri http://localhost:8080/api/services -UseBasicParsing -TimeoutSec 5; Write-Host (\'API /api/services OK (HTTP \' + $svc.StatusCode + \').\'); $cat=Invoke-WebRequest -Uri http://localhost:8080/api/categories -UseBasicParsing -TimeoutSec 5; Write-Host (\'API /api/categories OK (HTTP \' + $cat.StatusCode + \').\'); $act=Invoke-WebRequest -Uri http://localhost:8080/actuator/prometheus -UseBasicParsing -TimeoutSec 5; Write-Host (\'Actuator Prometheus OK (HTTP \' + $act.StatusCode + \').\'); $f=Invoke-WebRequest -Uri http://localhost:3000 -UseBasicParsing -TimeoutSec 5; Write-Host (\'Frontend React OK (HTTP \' + $f.StatusCode + \').\'); $p=Invoke-WebRequest -Uri http://localhost:9090/-/ready -UseBasicParsing -TimeoutSec 5; Write-Host (\'Prometheus OK (HTTP \' + $p.StatusCode + \').\'); $g=Invoke-WebRequest -Uri http://localhost:3001/api/health -UseBasicParsing -TimeoutSec 5; Write-Host (\'Grafana OK (HTTP \' + $g.StatusCode + \').\')"'
            }
        }
    }

    post {
        success {
            echo 'Déploiement réussi !'
            echo 'Frontend   : http://localhost:3000'
            echo 'Services   : http://localhost:8080/api/services'
            echo 'Swagger    : http://localhost:3000/swagger-ui.html (ADMIN uniquement)'
            echo 'Grafana    : http://localhost:3001 (admin / admin)'
            echo 'Prometheus : http://localhost:9090'
        }
        failure {
            echo 'Le pipeline a échoué. Derniers logs du conteneur todo-springboot :'
            bat 'docker logs todo-springboot --tail 50 || exit /b 0'
        }
    }
}

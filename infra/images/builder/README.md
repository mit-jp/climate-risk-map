# climate_risk_map_builder

### First time build on server

simply run `crm_build.sh -p [postgres password] -b [host database directory]` or use the reference wrapper script `crm_build_wrapper.sh`

Then, configure the host machines apache vhost (something like /etc/httpd/conf.d/climate_risk_map.conf) with `host_apache_vhost.conf` as a template. 

Also, don't forget to comment out `Listen 80` in `/etc/httpd/conf/httpd.conf` or the vhost file will keep apache from starting

Once apache is started you should be able to hit the website at `https://example.com` and the api at `https://example.com/api/[api endpoint]` (`curl -k https://example.com/api/state`). Then you can also find the restricted section at https://example.com/api/editor!

Oh and dont forget to open port 80 and 443 on your host machines firewall...

Example command: `./crm_standup.sh -d /opt/crm_db/ -p <POSTGRES_PASSWORD> -g /opt/climate_risk_map/climate-risk-map-service/`


